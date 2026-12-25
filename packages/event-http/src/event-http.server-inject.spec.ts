import { Server } from 'node:http'

import { clearGlobalWooks, Controller, Moost } from 'moost'
import { afterEach, expect, it } from 'vitest'

import { Get } from './decorators'
import { MoostHttp } from './event-http'

let http: MoostHttp
afterEach(async () => {
  await http.getHttpApp().close()
  clearGlobalWooks()
})

function createApp(controller: new (server: Server) => unknown) {
  http = new MoostHttp()
  const app = new Moost({
    logger: { log() {}, info() {}, warn() {}, error() {}, debug() {} } as never,
  })
  app.adapter(http)
  app.registerControllers(controller as never)
  return app
}

it('a controller that injects `Server` before `listen()` is told why it cannot', async () => {
  @Controller()
  class TooEarly {
    constructor(public server: Server) {}

    @Get('x')
    x() {
      return 'x'
    }
  }
  await expect(createApp(TooEarly).init()).rejects.toThrow(/HTTP server does not exist yet/u)
})

it('`Server` is the listening server when the class is created later', async () => {
  @Controller()
  class PerRequest {
    constructor(public server: Server) {}

    @Get('port')
    port() {
      return (this.server.address() as { port: number }).port
    }
  }
  const app = createApp(PerRequest)
  await http.listen(0, '127.0.0.1')
  await app.init()
  const { port } = http.getHttpApp().getServer()!.address() as { port: number }
  const response = await fetch(`http://127.0.0.1:${port}/port`)
  expect(await response.json()).toBe(port)
})
