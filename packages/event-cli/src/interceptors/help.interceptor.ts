import { cliKind, useAutoHelp, useCommandLookupHelp } from '@wooksjs/event-cli'
import { current, eventTypeKey } from '@wooksjs/event-core'
import {
  defineBeforeInterceptor,
  Intercept,
  TInterceptorPriority,
  useControllerContext,
} from 'moost'

/** Options that ask for help in this process; the adapter parses them as flags. */
export const helpOptionKeys = new Set<string>()

/**
 * ### Interceptor Factory for CliHelpRenderer
 *
 * By default intercepts cli calls with flag --help
 * and prints help. Events of other adapters pass through.
 *
 * ```js
 * new Moost().applyGlobalInterceptors(cliHelpInterceptor({ colors: true }))
 * ```
 * @param opts {} { helpOptions: ['help', 'h'], colors: true } cli options to invoke help renderer
 * @returns TInterceptorDef
 */
export const cliHelpInterceptor = (opts?: {
  /**
   * CLI Options that invoke help
   * ```js
   * helpOptions: ['help', 'h']
   * ```
   */
  helpOptions?: string[]
  /**
   * Enable colored help
   */
  colors?: boolean
  /**
   * Enable lookup for a command
   */
  lookupLevel?: number
}) => {
  for (const key of opts?.helpOptions ?? ['help']) {
    helpOptionKeys.add(key)
  }
  return defineBeforeInterceptor(function cliHelp(reply) {
    const ctx = current()
    if (!ctx.has(eventTypeKey) || ctx.get(eventTypeKey) !== cliKind.name) {
      return // an event of another adapter
    }
    try {
      if (useAutoHelp(opts?.helpOptions, opts?.colors)) {
        reply('')
        return
      }
    } catch (error) {
      //
    }
    if (opts?.lookupLevel) {
      const { getMethod } = useControllerContext()
      if (!getMethod()) {
        useCommandLookupHelp(opts.lookupLevel)
      }
    }
  }, TInterceptorPriority.BEFORE_ALL)
}

/**
 * ## @Decorator
 * ### Interceptor Factory for CliHelpRenderer
 *
 * By default intercepts cli calls with flag --help
 * and prints help.
 *
 * ```ts
 * // default configuration
 * • @CliHelpInterceptor({ helpOptions: 'help', colors: true })
 *
 * // additional option -h to invoke help renderer
 * • @CliHelpInterceptor({ helpOptions: ['help', 'h'], colors: true })
 *
 * // redefine cli option to invoke help renderer
 * • @CliHelpInterceptor({ helpOptions: ['usage'] })
 * ```
 *
 * @param opts {} { helpOptions: ['help', 'h'], colors: true } cli options to invoke help renderer
 * @returns Decorator
 */
export const CliHelpInterceptor = (...opts: Parameters<typeof cliHelpInterceptor>) =>
  Intercept(cliHelpInterceptor(...opts))
