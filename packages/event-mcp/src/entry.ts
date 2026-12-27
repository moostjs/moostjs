import { All } from '@moostjs/event-http'
import {
  defineAfterInterceptor,
  getMoostMate,
  Intercept,
  TInterceptorPriority,
  useControllerContext,
} from 'moost'

import { MoostMcp } from './event-mcp'

/** Answers a request that the method itself did not answer. One for all, so that it runs once. */
const answer = defineAfterInterceptor(
  async (response, reply) => {
    if ((await response) === undefined) {
      const mcp = await useControllerContext().instantiate(MoostMcp)
      reply(await mcp.handle())
    }
  },
  // the last one is the first after the method: all others see the answer, or its error
  (TInterceptorPriority.AFTER_ALL + 1) as TInterceptorPriority,
)

/**
 * ## The route with the tools and prompts for AI assistants
 * ### @MethodDecorator
 *
 * A route like any other, for all HTTP methods: the guards of the app, of the controller and of
 * the method protect it. The method can be empty. Code in it runs first, and what it returns is
 * the answer.
 *
 * @param path - path of the route, default: the name of the method
 *
 * @example
 * ```ts
 * @Mcp()
 * @Authenticate(tokenGuard)
 * mcp() {}
 * ```
 */
export function Mcp(path?: string): MethodDecorator {
  const mate = getMoostMate()
  return mate.apply(
    // all methods: a client that tries another one than POST has to get the status 405
    All(path),
    Intercept(answer),
    // what `@SwaggerExclude()` writes: a call of a tool is no operation of an HTTP API
    mate.decorate('swaggerExclude' as 'label', true as unknown as string),
  )
}
