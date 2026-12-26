import { All } from '@moostjs/event-http'
import type { TClassConstructor } from 'moost'
import { Controller, getMoostMate } from 'moost'

/** The controller of the route that `MoostMcp` registers for its option `path`. */
export function createEndpoint(path: string, handle: () => Promise<Response>): TClassConstructor {
  // what `@SwaggerExclude()` writes: a call of a tool is no operation of an HTTP API
  @(getMoostMate().decorate('swaggerExclude' as 'label', true as unknown as string))
  @Controller()
  class McpEndpoint {
    @All(path)
    mcpEndpoint() {
      return handle()
    }
  }
  return McpEndpoint
}
