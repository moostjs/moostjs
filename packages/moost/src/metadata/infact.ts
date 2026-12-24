import type { TInfactClassMeta } from '@prostojs/infact'
import { getConstructor } from '@prostojs/mate'
import { useLogger } from '@wooksjs/event-core'

import { resolveEventScopeId } from '../event-scope'
import type { TClassConstructor, TFunction, TObject } from '../common-types'
import { getDefaultLogger } from '../logger'
import { runPipes } from '../pipes/run-pipes'
import { mergeSorted } from '../shared-utils'
import type { TInfactErrorDetail } from './diagnostics'
import { findTokenProviders, formatInfactErrorContext, formatScopeHint } from './diagnostics'
import type { TMoostMetadata, TMoostParamsMetadata } from './moost-metadata'
import { getMoostMate } from './moost-metadata'
import { MoostInfact } from './moost-infact'

const sharedMoostInfact = getNewMoostInfact()
const INFACT_BANNER = `${__DYE_DIM__ + __DYE_MAGENTA__}infact`
interface TInfactLoggingOptions {
  newInstance?: true | false | 'FOR_EVENT' | 'SINGLETON'
  warn?: true | false
  error?: true | false
}

let loggingOptions: TInfactLoggingOptions = {
  newInstance: 'SINGLETON',
  warn: true,
  error: true,
}

/** Configures which Infact DI events are logged (instance creation, warnings, errors). */
export function setInfactLoggingOptions(options: TInfactLoggingOptions) {
  loggingOptions = {
    ...loggingOptions,
    ...options,
  }
}

/** Returns the shared Infact DI container used by Moost for dependency injection. */
export function getMoostInfact() {
  return sharedMoostInfact
}

/**
 * Every SINGLETON instance currently held by an Infact container's **global**
 * registry (per-event `scopes` registries are excluded — those instances are
 * torn down with their event).
 *
 * Infact keeps the registry as a protected symbol-keyed object; this helper
 * centralizes the one cast needed to read it, so consumers
 * (`Moost.dispose()`, the `@moostjs/vite` dev plugin) do not each re-derive it.
 */
export function getInfactSingletonInstances(
  infact: ReturnType<typeof getMoostInfact> = getMoostInfact(),
): object[] {
  const { registry } = infact as unknown as { registry: Record<symbol, object> }
  return Object.getOwnPropertySymbols(registry)
    .map((k) => registry[k])
    .filter(Boolean)
}

const scopeVarsMap = new Map<string | symbol, unknown>()

/**
 * Define global scope name to be used with `@InjectFromScope` and `@InjectScopeVars` decorators
 *
 * You can read scoped vars with `getInfactScopeVars`
 * @param name scope name
 * @param scopeVars key-value object as scoped vars
 */
export function defineInfactScope<T extends object>(name: string | symbol, scopeVars: T) {
  scopeVarsMap.set(name, scopeVars)
  getMoostInfact().registerScope(name)
}

/**
 * Read scoped vars defined with `defineInfactScope`
 * @param name scope name
 * @returns key-value object as scoped vars
 */
export function getInfactScopeVars<T extends object>(name: string | symbol) {
  return scopeVarsMap.get(name) as T | undefined
}

type TInfactEventName = 'new-instance' | 'warn' | 'error'

/** Applies the `setInfactLoggingOptions` filters to an Infact event. */
function shouldLogInfactEvent(event: TInfactEventName, targetClass: TFunction): boolean {
  if (event === 'warn') {
    return !!loggingOptions.warn
  }
  if (event === 'error') {
    return !!loggingOptions.error
  }
  // 'new-instance'
  const scope = getMoostMate().read(targetClass)?.injectable || 'SINGLETON'
  return (
    loggingOptions.newInstance !== false &&
    (loggingOptions.newInstance === scope ||
      (loggingOptions.newInstance === 'SINGLETON' && scope === true))
  )
}

/** Renders the DI resolution-hierarchy breadcrumb (`⋱ A → B`). */
function formatHierarchy(args?: unknown[]): string {
  return `${__DYE_DIM__ + __DYE_BLUE__}⋱ ${args?.map(String).join(' → ') || ''}`
}

function formatNewInstanceArg(a: unknown): string {
  switch (typeof a) {
    case 'number':
    case 'boolean': {
      return `${__DYE_YELLOW__}${a}${__DYE_DIM__ + __DYE_BLUE__}`
    }
    case 'string': {
      return `${__DYE_GREEN_BRIGHT__}"${a.slice(0, 1)}..."${__DYE_DIM__ + __DYE_BLUE__}`
    }
    case 'object': {
      if (Array.isArray(a)) {
        return `[${a.length}]`
      }
      if (getConstructor(a)) {
        return getConstructor(a).name
      }
      return '{}'
    }
    default: {
      return '*'
    }
  }
}

/** Renders the resolved constructor args for the `new-instance` log line. */
function formatNewInstanceParams(args?: unknown[]): string {
  return (
    args
      ?.map(
        (a) =>
          `${__DYE_DIM__ + __DYE_BOLD__}${formatNewInstanceArg(a)}${__DYE_BOLD_OFF__ + __DYE_DIM__}`,
      )
      .join(', ') || ''
  )
}

/**
 * Renders an `'error'` event. Without `detail` the output is the plain
 * message format. With `detail` the D2 consumer context is rendered and,
 * when the failing `@Inject` token is class-provided on a sibling controller
 * of a registered app, the D4 scope hint is appended.
 */
function renderInfactError(
  targetClass: TFunction,
  message: string,
  args?: unknown[],
  detail?: TInfactErrorDetail,
): string {
  if (!detail) {
    const instance = `${__DYE_UNDERSCORE__}${targetClass.name}${__DYE_UNDERSCORE_OFF__}`
    return `Failed to instantiate ${instance}. ${message} ${formatHierarchy(args)}`
  }
  let text = formatInfactErrorContext(targetClass.name, message, detail)
  if (detail.injectToken !== undefined) {
    const hint = formatScopeHint(detail.injectToken, findTokenProviders(detail.injectToken))
    if (hint) {
      text += `\n  ${hint}`
    }
  }
  return text
}

/**
 * A SINGLETON first created during an event can take a `FOR_EVENT` dependency (at startup that
 * fails): it then holds the instance of this event for good. Told once, as it is created once.
 */
function warnOnKeptEventInstance(targetClass: TFunction, args?: unknown[]) {
  const mate = getMoostMate()
  if (mate.read(targetClass)?.injectable === 'FOR_EVENT') {
    return
  }
  for (const arg of args ?? []) {
    const type = arg && typeof arg === 'object' ? getConstructor(arg) : undefined
    if (type && mate.read(type)?.injectable === 'FOR_EVENT') {
      onInfactEvent(
        'warn',
        targetClass,
        `This SINGLETON was created during an event and takes the FOR_EVENT "${type.name}": it keeps the "${type.name}" of this event for all later ones. Make ${targetClass.name} FOR_EVENT, or get "${type.name}" per event with useControllerContext().instantiate().`,
      )
    }
  }
}

/**
 * Infact event sink. @prostojs/infact passes a `detail` payload as the 5th
 * argument on `'error'` events, which drives the rich D2/D4 rendering (see
 * `renderInfactError`). Exported for tests, which invoke it directly.
 */
// oxlint-disable-next-line max-params -- infact `on` signature (5th arg `detail`)
export function onInfactEvent(
  event: TInfactEventName,
  targetClass: TFunction,
  message: string,
  args?: unknown[],
  detail?: TInfactErrorDetail,
) {
  if (event === 'new-instance') {
    warnOnKeptEventInstance(targetClass, args)
  }
  if (!shouldLogInfactEvent(event, targetClass)) {
    return
  }
  let logger
  try {
    // useLogger(topic) derives a child logger via createTopic when supported,
    // falling back to the base logger otherwise
    logger = event === 'error' ? getDefaultLogger(INFACT_BANNER) : useLogger(INFACT_BANNER)
  } catch {
    logger = getDefaultLogger(INFACT_BANNER)
  }
  const instance = `${__DYE_UNDERSCORE__}${targetClass.name}${__DYE_UNDERSCORE_OFF__}`
  if (event === 'new-instance') {
    logger.info(`new ${instance}${__DYE_DIM__ + __DYE_BLUE__}(${formatNewInstanceParams(args)})`)
  } else if (event === 'warn') {
    logger.warn(`${instance} - ${message} ${formatHierarchy(args)}`)
  } else {
    logger.error(renderInfactError(targetClass, message, args, detail))
  }
}

/**
 * Get Infact instance (used for Dependency Injections)
 */
export function getNewMoostInfact() {
  const infactInstance: MoostInfact = new MoostInfact({
    describeClass(classConstructor) {
      const meta = getMoostMate().read(classConstructor)
      for (const param of meta?.params ?? []) {
        if (param?.circular) {
          // the emitted type of a class still loading is `Object` or `undefined`
          param.type = param.circular() as TFunction
        }
      }
      return {
        injectable: !!meta?.injectable,
        global: false,
        constructorParams: meta?.params || [],
        provide: meta?.provide,
        properties: meta?.properties || [],
        scopeId: meta?.injectable === 'FOR_EVENT' ? resolveEventScopeId() : undefined,
      } as unknown as TInfactClassMeta<TMoostParamsMetadata> & TMoostMetadata
    },

    resolveParam({ paramMeta, customData, classConstructor, index, scopeId, instantiate }) {
      if (paramMeta && customData?.pipes) {
        return runPipes(
          paramMeta.pipes ? mergeSorted(customData.pipes, paramMeta.pipes) : customData.pipes,
          undefined,
          {
            paramMeta,
            type: classConstructor,
            key: 'constructor',
            scopeId,
            classMeta: getMoostMate().read(classConstructor),
            index,
            targetMeta: paramMeta,
            instantiate,
          },
          'PARAM',
        )
      }
    },

    describeProp(classConstructor, key) {
      const meta = getMoostMate().read(classConstructor, key)
      return meta as TMoostMetadata
    },

    resolveProp({
      instance,
      key,
      initialValue,
      propMeta,
      scopeId,
      classMeta,
      customData,
      classConstructor,
      instantiate,
    }) {
      if (propMeta?.fromScope !== undefined) {
        return infactInstance.get(propMeta.type as TClassConstructor<TObject>, {
          provide: { ...customData?.provide, ...classMeta.provide },
          replace: customData?.replace,
          customData,
          fromScope: propMeta.fromScope,
        })
      }
      if (propMeta && customData?.pipes) {
        return runPipes(
          customData.pipes,
          initialValue,
          {
            instance,
            type: classConstructor,
            key,
            scopeId,
            propMeta,
            targetMeta: propMeta,
            classMeta: classMeta as unknown as TMoostMetadata,
            instantiate,
          },
          'PROP',
        )
      }
    },

    storeProvideRegByInstance: true,

    // @prostojs/infact passes the optional 5th `detail` arg on DI errors
    on: onInfactEvent,
  })
  return infactInstance
}
