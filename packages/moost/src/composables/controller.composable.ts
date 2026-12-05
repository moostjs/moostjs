import type { EventContext } from '@wooksjs/event-core'
import { current } from '@wooksjs/event-core'

import { getConstructor } from '@prostojs/mate'

import { adapterProvideToken, getAdapterBrand } from '../adapter-brand'
import type { TAny, TClassConstructor } from '../common-types'
import { getDefaultLogger } from '../logger'
import { getMoostInfact, getMoostMate } from '../metadata'
import { globalKey } from './global-key'

/**
 * The controller context of an event — one slot, written once per dispatch. `@moostjs/otel` reads
 * it by name (`globalKey` interns it): keep the name and the `instance`/`method`/`route` fields.
 */
interface TControllerContextRecord {
  instance: unknown
  method: string
  route: string
  /** `undefined` = never set on this context chain (`getPrefix()` throws, as an unset key). */
  prefix: string | undefined
}

const controllerContextKey = globalKey<TControllerContextRecord>('controller.context')

/**
 * Sets the controller context for the current event scope.
 * Called internally by adapters when dispatching events to handlers.
 *
 * Written on the event's OWN context: an event running as a child of another (a workflow run
 * under the HTTP request that started it) never replaces the parent event's controller context.
 */
export function setControllerContext<T>(
  controller: T,
  method: keyof T,
  route: string,
  opts?: { prefix?: string; ctx?: EventContext },
) {
  const _ctx = opts?.ctx || current()
  let prefix = opts?.prefix
  if (prefix === undefined && _ctx.has(controllerContextKey)) {
    // no prefix given: the previously set one stays in effect
    prefix = _ctx.get(controllerContextKey).prefix
  }
  _ctx.setOwn(controllerContextKey, {
    instance: controller,
    method: method as string,
    route,
    prefix,
  })
}

/** Reads the controller context; throws the per-field "not set" error when there is none. */
function readControllerContext(ctx: EventContext, field: string): TControllerContextRecord {
  try {
    return ctx.get(controllerContextKey)
  } catch {
    throw new Error(`Key "controller.${field}" is not set`)
  }
}

/** Brands already warned about by {@link brandedAdapterFor} (one warning per process). */
const reportedAdapterCopies = new Set<string>()

/**
 * The attached adapter `instantiate(c)` resolves through its brand (see `MOOST_ADAPTER_BRAND`)
 * when `c` is not that adapter's own class: a base class of a custom adapter, or the adapter class
 * from another copy of its package (warned once). `undefined` → the plain DI lookup applies.
 */
function brandedAdapterFor(controller: object, c: TClassConstructor<unknown>): object | undefined {
  const brand = getAdapterBrand(c)
  if (brand === undefined) {
    return undefined
  }
  const registries = getMoostInfact().getInstanceRegistries(controller)
  const adapter = registries.provide?.[adapterProvideToken(brand)]?.fn() as object | undefined
  const attached = adapter ? getConstructor(adapter) : undefined
  // A subclass of the attached adapter's class is a distinct injectable, not the adapter.
  if (!attached || attached === c || c.prototype instanceof attached) {
    return undefined
  }
  if (!(adapter instanceof c) && !reportedAdapterCopies.has(brand)) {
    reportedAdapterCopies.add(brand)
    getDefaultLogger('moost').warn(
      `instantiate(${c.name}) resolved the attached adapter through its brand "${brand}": the class passed in comes from another copy of its package. Two copies of a package split its module state — make the bundler / SSR externalization load one copy (for @moostjs/vite see the ssrExternalCheck warnings).`,
    )
  }
  return adapter
}

/**
 * Provides access to the current controller context within an event handler.
 * Returns utilities for accessing the controller instance, method metadata, and DI.
 */
export function useControllerContext<T extends object>(ctx?: EventContext) {
  const _ctx = ctx || current()

  const getController = () => readControllerContext(_ctx, 'instance').instance as T
  const getMethod = () => readControllerContext(_ctx, 'method').method as string | undefined
  const getRoute = () => readControllerContext(_ctx, 'route').route
  const getPrefix = () => {
    const { prefix } = readControllerContext(_ctx, 'prefix')
    if (prefix === undefined) {
      throw new Error('Key "controller.prefix" is not set')
    }
    return prefix
  }
  // todo: add generic types to getControllerMeta
  const getControllerMeta = <TT extends object>() =>
    getMoostMate<TT, TT, TT>().read(getController())
  // todo: add generic types to getMethodMeta
  const getMethodMeta = <TT extends object>(name?: string) =>
    getMoostMate<TT, TT, TT>().read(getController(), name || getMethod())

  function instantiate<TT>(c: TClassConstructor<TT>): Promise<TT> {
    const controller = getController()
    const adapter = brandedAdapterFor(controller, c)
    return adapter
      ? Promise.resolve(adapter as TT)
      : (getMoostInfact().getForInstance(controller, c as TClassConstructor<TAny>) as Promise<TT>)
  }

  return {
    instantiate,
    getRoute,
    getPrefix,
    getController,
    getMethod,
    getControllerMeta,
    getMethodMeta,
    getPropertiesList: () => getControllerMeta()?.properties || [],
    getScope: () => getControllerMeta()?.injectable || 'SINGLETON',
    getParamsMeta: () => getMethodMeta()?.params || [],
    getPropMeta: (name: string) => getMethodMeta(name),
  }
}
