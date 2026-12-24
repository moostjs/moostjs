import { clearGlobalWooks, Controller, Moost } from 'moost'
import { Agent, createServer, get } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Get } from './decorators'
import type { TMoostHttpOptions } from './event-http'
import { MoostHttp } from './event-http'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let disposed = false
let slowStarted = 0
const streams: ReadableStreamDefaultController[] = []

@Controller()
class RoutesController {
  @Get('slow')
  async slow() {
    slowStarted++
    await wait(60)
    return disposed ? 'too late' : 'done'
  }

  @Get('sse')
  sse() {
    const body = new ReadableStream({
      start(stream) {
        streams.push(stream)
        stream.enqueue(new TextEncoder().encode('data: 1\n\n'))
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  }
}

async function boot(options?: TMoostHttpOptions, attach = false) {
  const app = new Moost()
  const http = app.adapter(new MoostHttp(options))
  app.registerControllers(RoutesController)
  app.addDisposeHook(() => (disposed = true))
  await app.init()
  if (attach) {
    const server = createServer(http.getServerCb())
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    http.getHttpApp().attachServer(server)
  } else {
    await http.listen(0, '127.0.0.1')
  }
  const server = http.getHttpApp().getServer()!
  server.keepAliveTimeout = 60_000
  const { port } = server.address() as { port: number }
  return { app, port }
}

/** One GET; resolves with the response and its body (`undefined`: a stream left open). */
function request(port: number, path: string, agent?: Agent) {
  return new Promise<{ res: IncomingMessage; body?: string }>((resolve, reject) => {
    get({ host: '127.0.0.1', port, path, agent }, (res) => {
      if (path === '/sse') {
        res.on('error', () => {})
        res.once('data', () => resolve({ res }))
        return
      }
      let body = ''
      res.on('data', (chunk) => (body += String(chunk)))
      res.on('end', () => resolve({ res, body }))
    }).on('error', reject)
  })
}

/** How long `app.dispose()` takes, in ms. */
async function timeDispose(app: Moost) {
  const started = performance.now()
  await app.dispose()
  return performance.now() - started
}

describe('MoostHttp: app.dispose() with clients connected', () => {
  beforeEach(() => {
    clearGlobalWooks()
    disposed = false
    slowStarted = 0
  })

  it("a `phase: 'drain'` hook that ends the open streams saves the timeout", async () => {
    const { app, port } = await boot()
    app.addDisposeHook(() => streams.splice(0).forEach((stream) => stream.close()), {
      phase: 'drain',
    })
    await request(port, '/sse')

    expect(await timeDispose(app)).toBeLessThan(1000)
    expect(disposed).toBe(true)
  })

  it.each([
    ['listen()', false],
    ['attachServer()', true],
  ])('ends busy keep-alive connections after their response: %s', async (_name, attach) => {
    const { app, port } = await boot(undefined, attach)
    const agent = new Agent({ keepAlive: true, maxSockets: 1 })
    const bodies: string[] = []
    let last: IncomingMessage | undefined
    // asks again as soon as it is answered, on one connection
    const client = (async () => {
      try {
        for (;;) {
          const { res, body } = await request(port, '/slow', agent)
          last = res
          bodies.push(body!)
        }
      } catch {
        // the server is gone
      }
    })()
    // one answered, the next one running
    await vi.waitUntil(() => bodies.length > 0 && slowStarted > bodies.length, { interval: 2 })
    const answered = bodies.length

    expect(await timeDispose(app)).toBeLessThan(1000)
    expect(disposed).toBe(true)
    await client
    agent.destroy()
    // the request running at dispose() was answered, by handlers whose resources were still open
    expect(bodies.length).toBeGreaterThan(answered)
    expect(new Set(bodies)).toEqual(new Set(['done']))
    expect(last?.headers.connection === 'close' || bodies.length === answered + 1).toBe(true)
  })

  it('closes a response that stays open after `disposeTimeout`', async () => {
    const { app, port } = await boot({ disposeTimeout: 100 })
    const { res } = await request(port, '/sse')
    const closed = new Promise((resolve) => res.on('close', resolve))

    const ms = await timeDispose(app)
    expect(ms).toBeGreaterThanOrEqual(90)
    expect(ms).toBeLessThan(1500)
    expect(disposed).toBe(true)
    await closed
  })
})
