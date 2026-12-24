import { Infact } from '@prostojs/infact'
import type { TProvideRegistry, TReplaceRegistry } from '@prostojs/infact'

import type { TFunction } from '../common-types'
import { syncEventScope } from '../event-scope'
import type { TPipeData } from '../pipes'
import type { TInfactErrorDetail } from './diagnostics'
import { formatInfactErrorContext } from './diagnostics'
import type { TMoostMetadata, TMoostParamsMetadata } from './moost-metadata'

/**
 * Infact `customData` of a moost resolution: the pipes its params and props resolve through, and
 * the controller's registries, which infact does not hand to property resolution.
 */
export interface TMoostInfactCustom {
  pipes?: TPipeData[]
  provide?: TProvideRegistry
  replace?: TReplaceRegistry
}

/**
 * The moost DI container. A direct scope (un)registration of the current event's own scope
 * keeps its on-demand registration state in step (see `syncEventScope`).
 */
export class MoostInfact extends Infact<
  TMoostMetadata,
  TMoostMetadata,
  TMoostParamsMetadata,
  TMoostInfactCustom
> {
  override registerScope(scopeId: string | symbol) {
    super.registerScope(scopeId)
    syncEventScope(scopeId, true)
  }

  override unregisterScope(scopeId: string | symbol) {
    super.unregisterScope(scopeId)
    syncEventScope(scopeId, false)
  }

  /** The thrown error names the class itself: the `on` sink, which logs it, may be silenced. */
  // oxlint-disable-next-line max-params -- infact signature
  protected override panicOwnError(
    targetClass: TFunction,
    text: string,
    hierarchy?: string[],
    detail?: TInfactErrorDetail,
  ) {
    const message = formatInfactErrorContext(targetClass.name, text, { ...detail, hierarchy })
    return this.panic(targetClass, new Error(message), text, hierarchy, detail)
  }
}
