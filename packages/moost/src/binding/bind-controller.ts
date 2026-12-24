import type { TEmpty, TObject } from '../common-types'
import type { TMoostHandler, TMoostMetadata, TMoostParamsMetadata } from '../metadata'
import { getMoostMate } from '../metadata'
import { sharedPipes } from '../pipes/shared-pipes'
import { resolveArguments } from '../resolve-arguments'
import { joinPrefix, mergeSorted } from '../shared-utils'
import type { TControllerOverview, THandlerOverview } from '../types'
import { getIterceptorHandlerFactory } from '../utils'
import type { TBindControllerOptions } from './bind-types'
import { auditParams } from './param-audit'
import { getInstanceOwnMethods } from './utils'

export async function bindControllerMethods(options: TBindControllerOptions) {
  const opts = options || {}
  const { getInstance } = opts
  const { classConstructor } = opts
  const { adapters } = opts
  opts.globalPrefix = opts.globalPrefix || ''
  opts.provide = opts.provide || {}
  const fakeInstance = Object.create(classConstructor.prototype) as TObject
  const methods = getInstanceOwnMethods(fakeInstance)
  const mate = getMoostMate()
  const meta = mate.read(classConstructor) || ({} as TMoostMetadata)
  const ownPrefix =
    typeof opts.replaceOwnPrefix === 'string'
      ? opts.replaceOwnPrefix
      : meta.controller?.prefix || ''
  const prefix = joinPrefix(opts.globalPrefix, ownPrefix)

  const controllerOverview: TControllerOverview = {
    meta,
    computedPrefix: prefix,
    type: classConstructor,
    handlers: [],
  }

  for (const method of methods) {
    const methodMeta = getMoostMate().read(fakeInstance, method as string) || ({} as TMoostMetadata)

    // D1 param audit (warn-only for method params) — covers event handlers and @MoostInit hooks
    if (options.reportParamAudit && (methodMeta.moostInit || methodMeta.handlers?.length)) {
      options.reportParamAudit(
        auditParams(methodMeta.params, {
          className: classConstructor.name,
          methodName: method as string,
        }),
      )
    }

    if (methodMeta.moostDispose && meta.injectable === 'FOR_EVENT') {
      throw new Error(
        `@MoostDispose is not allowed on a FOR_EVENT controller (${classConstructor.name}.${String(
          method,
        )}). Dispose hooks run on the SINGLETON instance; FOR_EVENT instances are torn down with their event — put the hook on the singleton that owns the resource.`,
      )
    }

    if (methodMeta.moostInit) {
      if (meta.injectable === 'FOR_EVENT') {
        throw new Error(
          `@MoostInit is not allowed on a FOR_EVENT controller (${classConstructor.name}.${String(
            method,
          )}). Init hooks run once at boot on the SINGLETON instance; FOR_EVENT controllers have no init-time instance.`,
        )
      }
      // Init params resolve through the RESOLVE pipe only — no global/transform/
      // validate pipes and no interceptors. This is DI/injection, not an event.
      const initArgsPipes = (methodMeta.params || ([] as TMoostParamsMetadata[])).map((p) => ({
        meta: p,
        pipes: sharedPipes,
      }))
      options.registerInitHook?.({
        priority: methodMeta.moostInit.priority,
        method: method as string,
        computedPrefix: prefix,
        getInstance,
        resolveArgs: resolveArguments(initArgsPipes, {
          classMeta: meta,
          methodMeta,
          type: classConstructor,
          key: method,
        }),
      })
    }

    if (!methodMeta.handlers?.length) {
      continue
    }

    const pipes = mergeSorted(opts.pipes, methodMeta.pipes)
    const interceptors = mergeSorted(opts.interceptors, meta.interceptors, methodMeta.interceptors)

    const getIterceptorHandler = getIterceptorHandlerFactory(interceptors, getInstance, pipes)

    // preparing pipes
    const argsPipes: {
      meta: TMoostParamsMetadata
      pipes: typeof pipes
    }[] = []
    for (const p of methodMeta.params || ([] as TMoostParamsMetadata[])) {
      argsPipes.push({
        meta: p,
        pipes: mergeSorted(pipes, p.pipes),
      })
    }

    const resolveArgs = resolveArguments(argsPipes, {
      classMeta: meta,
      methodMeta,
      type: classConstructor,
      key: method,
    })

    const wm = new WeakMap<Required<typeof methodMeta>['handlers'][0], THandlerOverview>()

    controllerOverview.handlers.push(
      ...methodMeta.handlers.map((h) => {
        const data: THandlerOverview = {
          meta: methodMeta,
          path: h.path,
          type: h.type,
          method,
          handler: h,
          registeredAs: [],
        }
        wm.set(h, data)
        return data
      }),
    )

    for (const adapter of adapters) {
      await adapter.bindHandler({
        prefix,
        fakeInstance,
        getInstance,
        method,
        handlers: methodMeta.handlers,
        getIterceptorHandler,
        resolveArgs,
        controllerName: classConstructor.name,
        logHandler: (eventName: string) => {
          options.moostInstance.logMappedHandler(eventName, classConstructor, method as string)
        },
        register(h: TMoostHandler<TEmpty>, path: string, args: string[]) {
          const data = wm.get(h)
          if (data) {
            data.registeredAs.push({
              path,
              args,
            })
          }
        },
      })
    }
  }
  return controllerOverview
}
