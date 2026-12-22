import { current, getContextInjector } from '@wooksjs/event-core'

import { getInstanceOwnMethods } from './binding/utils'
import type { TAny, TClassConstructor, TObject } from './common-types'
import { setInterceptOriginal, setInterceptResult } from './composables'
import type { TInterceptorDef, TInterceptorDefFactory } from './decorators'
import { InterceptorHandler } from './interceptor-handler'
import type { TInterceptorEntry } from './interceptor-handler'
import type { TInterceptorData, TMoostMetadata, TMoostParamsMetadata } from './metadata'
import { getMoostInfact, getMoostMate } from './metadata'
import type { TPipeData } from './pipes'
import { resolveArguments } from './resolve-arguments'
import { isThenable, mergeSorted } from './shared-utils'

const mate = getMoostMate()

const noInterceptors = () => undefined

const isForEvent = (instance: TObject) => mate.read(instance)?.injectable === 'FOR_EVENT'

interface TInterceptorMethods {
  before?: string
  after?: string
  error?: string
}

type TArgsResolver = () => unknown[] | Promise<unknown[]>

const HOOK_DECORATORS = { before: '@Before()', after: '@After()', error: '@OnError()' }

function findInterceptorMethods(handler: TClassConstructor): TInterceptorMethods {
  const fakeInstance = Object.create(handler.prototype) as TObject
  const methods = getInstanceOwnMethods(fakeInstance)
  const result: TInterceptorMethods = {}
  for (const method of methods) {
    const methodMeta = mate.read(fakeInstance, method as string)
    const hook = methodMeta?.interceptorHook
    if (hook === 'before' || hook === 'after' || hook === 'error') {
      const other = result[hook]
      if (other !== undefined) {
        const names = [other, method as string].toSorted().join('() and ')
        throw new Error(
          `Interceptor "${handler.name}" has more than one ${HOOK_DECORATORS[hook]} method: ${names}(). Only one runs: merge them into one method, or split the class.`,
        )
      }
      result[hook] = method as string
    }
  }
  if (!result.before && !result.after && !result.error) {
    throw new Error(
      `Interceptor "${handler.name}" has no @Before(), @After() or @OnError() method, so it would do nothing. A subclass needs @Inherit() to keep the hooks of its base class.`,
    )
  }
  return result
}

function buildMethodResolver(opts: {
  handler: TClassConstructor
  methodName: string
  pipes: TPipeData[]
  classMeta: TMoostMetadata
}): TArgsResolver | undefined {
  const fakeInstance = Object.create(opts.handler.prototype) as TObject
  const methodMeta = mate.read(fakeInstance, opts.methodName) || ({} as TMoostMetadata)
  const argsPipes: { meta: TMoostParamsMetadata; pipes: TPipeData[] }[] = []
  for (const p of methodMeta.params || ([] as TMoostParamsMetadata[])) {
    argsPipes.push({
      meta: p,
      pipes: mergeSorted(opts.pipes, p.pipes),
    })
  }
  if (argsPipes.length === 0) {
    return undefined
  }
  return resolveArguments(argsPipes, {
    classMeta: opts.classMeta,
    methodMeta,
    type: opts.handler,
    key: opts.methodName,
  })
}

function callWithArgs(instance: TObject, methodName: string, resolveArgs: TArgsResolver) {
  const ci = getContextInjector<string>()
  const args = ci ? ci.with('Arguments:resolve', resolveArgs) : resolveArgs()
  if (isThenable(args)) {
    return (args as Promise<unknown[]>).then((a) =>
      (instance[methodName as keyof TObject] as TAny)(...a),
    )
  }
  return (instance[methodName as keyof TObject] as TAny)(...(args as unknown[]))
}

function callMethod(instance: TObject, methodName: string, resolveArgs?: TArgsResolver) {
  if (resolveArgs) {
    return callWithArgs(instance, methodName, resolveArgs)
  }
  return (instance[methodName as keyof TObject] as TAny)()
}

function createClassInterceptorFactory(opts: {
  handler: TClassConstructor
  methods: TInterceptorMethods
  resolvers: Record<string, TArgsResolver | undefined>
  getTargetInstance: () => Promise<TObject> | TObject
  pipes: TPipeData[]
  /** `false` for a `FOR_EVENT` interceptor class: a fresh instance (and def) per event. */
  cacheable: boolean
}): TInterceptorDefFactory {
  const infact = getMoostInfact()
  // The interceptor class' own DI (constructor params, props) resolves through its merged pipes
  const customData = { pipes: opts.pipes }
  // A non-FOR_EVENT interceptor resolves to one instance per target: build its def once per
  // target instance. Bind-time state — a re-init / HMR rebinds and starts over; a failed
  // resolution is never cached.
  const defs = opts.cacheable ? new WeakMap<TObject, TInterceptorDef>() : undefined

  function buildDef(instance: TObject): TInterceptorDef {
    const def: TInterceptorDef = {}

    if (opts.methods.before) {
      const methodName = opts.methods.before
      const resolveArgs = opts.resolvers[methodName]
      def.before = () => callMethod(instance, methodName, resolveArgs)
    }

    if (opts.methods.after) {
      const methodName = opts.methods.after
      const resolveArgs = opts.resolvers[methodName]
      def.after = (response, _reply, original) => {
        const ctx = current()
        setInterceptResult(response, ctx)
        setInterceptOriginal(original, ctx)
        return callMethod(instance, methodName, resolveArgs)
      }
    }

    if (opts.methods.error) {
      const methodName = opts.methods.error
      const resolveArgs = opts.resolvers[methodName]
      def.error = (error, _reply, original) => {
        const ctx = current()
        setInterceptResult(error, ctx)
        setInterceptOriginal(original, ctx)
        return callMethod(instance, methodName, resolveArgs)
      }
    }

    return def
  }

  function fromTarget(targetInstance: TObject): TInterceptorDef | Promise<TInterceptorDef> {
    const cached = defs?.get(targetInstance)
    if (cached) {
      return cached
    }
    // Like `getForInstance`, but keeping the interceptor's merged pipes as `customData`
    const registries = infact.getInstanceRegistries(targetInstance)
    const result = infact.get(opts.handler as TClassConstructor<TAny>, {
      provide: registries.provide || {},
      replace: registries.replace,
      customData,
    })
    const remember = (instance: TObject) => {
      const def = buildDef(instance)
      // Not for a FOR_EVENT interceptor (a `replace` registry may have swapped one in), nor for
      // a FOR_EVENT target — a fresh target per event would only churn the map
      if (defs && !isForEvent(instance) && !isForEvent(targetInstance)) {
        defs.set(targetInstance, def)
      }
      return def
    }
    if (isThenable(result)) {
      return (result as Promise<TObject>).then(remember)
    }
    return remember(result as TObject)
  }

  return () => {
    const result = opts.getTargetInstance()
    if (isThenable(result)) {
      return (result as Promise<TObject>).then(fromTarget)
    }
    return fromTarget(result as TObject)
  }
}

export function getIterceptorHandlerFactory(
  interceptors: TInterceptorData[],
  getTargetInstance: () => Promise<TObject> | TObject,
  pipes: TPipeData[],
): () => InterceptorHandler | undefined {
  if (interceptors.length === 0) {
    return noInterceptors
  }

  const precomputedHandlers = interceptors.map<TInterceptorEntry>(({ handler, name }) => {
    const spanName = `Interceptor:${name}`
    if (typeof handler !== 'function') {
      return { handler, name, spanName }
    }

    const interceptorMeta = mate.read(handler)
    if (!interceptorMeta?.interceptor) {
      throw new Error(
        `Invalid interceptor "${name}": must be TInterceptorDef or @Interceptor class (a subclass of one needs @Inherit())`,
      )
    }

    const classMeta = interceptorMeta as TMoostMetadata
    const methods = findInterceptorMethods(handler as TClassConstructor)
    const mergedPipes = mergeSorted(pipes, classMeta.pipes)

    const resolvers: Record<string, TArgsResolver | undefined> = {}
    for (const hook of ['before', 'after', 'error'] as const) {
      const methodName = methods[hook]
      if (methodName) {
        resolvers[methodName] = buildMethodResolver({
          handler: handler as TClassConstructor,
          methodName,
          pipes: mergedPipes,
          classMeta,
        })
      }
    }

    return {
      handler: createClassInterceptorFactory({
        handler: handler as TClassConstructor,
        methods,
        resolvers,
        getTargetInstance,
        pipes: mergedPipes,
        cacheable: classMeta.injectable !== 'FOR_EVENT',
      }),
      name,
      spanName,
    }
  })

  return () => new InterceptorHandler(precomputedHandlers)
}
