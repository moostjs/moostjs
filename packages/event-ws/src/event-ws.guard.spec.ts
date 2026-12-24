import { MoostHttp, Upgrade } from '@moostjs/event-http'
import type { WooksWs } from '@wooksjs/event-ws'
import {
  Before,
  clearGlobalWooks,
  Controller,
  defineBeforeInterceptor,
  Inject,
  Intercept,
  Interceptor,
  Moost,
  MoostDispose,
  Overtake,
  TInterceptorPriority,
} from 'moost'
import type { TOvertakeFn } from 'moost'
import net from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Connect, Disconnect, Message } from './decorators'
import { MoostWs } from './event-ws'
import { WsError } from './index'

const noop = () => {}
const errors: string[] = []
const logger = {
  log: noop,
  info: noop,
  debug: noop,
  trace: noop,
  warn: noop,
  fatal: noop,
  error: (...args: unknown[]) => void errors.push(args.map(String).join(' ')),
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 1))
const refuse = () => new WsError(401, 'no entry')

@Interceptor(TInterceptorPriority.GUARD)
class SyncClassGuard {
  @Before()
  check(@Overtake() reply: TOvertakeFn) {
    reply(refuse())
  }
}

@Interceptor(TInterceptorPriority.GUARD)
class AsyncClassGuard {
  @Before()
  async check(@Overtake() reply: TOvertakeFn) {
    await tick()
    reply(refuse())
  }
}

const guards = {
  'sync function': defineBeforeInterceptor((reply) => {
    reply(refuse())
  }, TInterceptorPriority.GUARD),
  'async function': defineBeforeInterceptor(async (reply) => {
    await tick()
    reply(refuse())
  }, TInterceptorPriority.GUARD),
  'sync class': SyncClassGuard,
  'async class': AsyncClassGuard,
}

let app: Moost
let http: MoostHttp

async function boot(controller: Function) {
  app = new Moost({ logger })
  http = new MoostHttp({ logger })
  app.adapter(http)
  app.adapter(new MoostWs({ httpApp: http, wooksWs: { logger } }))
  app.registerControllers(controller as never)
  await app.init()
  await http.listen(0, '127.0.0.1')
  return (http.getHttpApp().getServer()!.address() as { port: number }).port
}

async function connect(port: number) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  const closed = new Promise<CloseEvent>((resolve) => {
    socket.addEventListener('close', resolve)
  })
  await new Promise((resolve) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', resolve)
  })
  return { socket, closed }
}

function call(socket: WebSocket, path: string) {
  return new Promise<unknown>((resolve) => {
    socket.addEventListener('message', (e) => resolve(JSON.parse(String(e.data))), { once: true })
    socket.send(JSON.stringify({ event: 'm', path, id: 1 }))
  })
}

describe('a guard replying with an Error refuses a WebSocket event', () => {
  beforeEach(() => {
    clearGlobalWooks()
    errors.length = 0
  })
  afterEach(async () => {
    await app.dispose()
  })

  it.each(Object.entries(guards))('%s on @Connect: the connection is closed', async (_n, guard) => {
    const ran: string[] = []

    @Controller()
    class Ctrl {
      constructor(@Inject('WooksWs') private ws: WooksWs) {}

      @Upgrade('ws')
      upgrade() {
        return this.ws.upgrade()
      }

      @Connect()
      @Intercept(guard)
      connect() {
        ran.push('connect')
      }
    }

    const { closed } = await connect(await boot(Ctrl))
    expect(await closed).toMatchObject({ code: 1008, reason: 'no entry' })
    expect(ran).toEqual([])
  })

  it.each(Object.entries(guards))('%s on @Message: the client gets an error', async (_n, guard) => {
    @Controller()
    class Ctrl {
      constructor(@Inject('WooksWs') private ws: WooksWs) {}

      @Upgrade('ws')
      upgrade() {
        return this.ws.upgrade()
      }

      @Message('m', 'guarded')
      @Intercept(guard)
      guarded() {
        return 'SECRET'
      }

      @Message('m', 'returned')
      returned() {
        return new WsError(409, 'conflict')
      }

      @Message('m', 'open')
      open() {
        return 'open'
      }
    }

    const { socket } = await connect(await boot(Ctrl))
    expect(await call(socket, '/guarded')).toEqual({
      id: 1,
      error: { code: 401, message: 'no entry' },
    })
    expect(await call(socket, '/returned')).toEqual({
      id: 1,
      error: { code: 409, message: 'conflict' },
    })
    expect(await call(socket, '/open')).toEqual({ id: 1, data: 'open' })
  })

  it.each(Object.entries(guards))('%s on @Disconnect: logged as a failure', async (_n, guard) => {
    const ran: string[] = []

    @Controller()
    class Ctrl {
      constructor(@Inject('WooksWs') private ws: WooksWs) {}

      @Upgrade('ws')
      upgrade() {
        return this.ws.upgrade()
      }

      @Disconnect()
      @Intercept(guard)
      disconnect() {
        ran.push('disconnect')
      }
    }

    const { socket } = await connect(await boot(Ctrl))
    socket.close()
    await vi.waitFor(() => expect(errors.join('\n')).toContain('no entry'))
    expect(ran).toEqual([])
  })

  it.each(Object.entries(guards))(
    '%s on @Upgrade: the client gets the status',
    async (_n, guard) => {
      const ran: string[] = []

      @Controller()
      class Ctrl {
        @Upgrade('ws')
        @Intercept(guard)
        upgrade() {
          ran.push('upgrade')
        }
      }

      const port = await boot(Ctrl)
      const socket = net.connect(port, '127.0.0.1')
      let received = ''
      socket.on('data', (chunk) => (received += String(chunk)))
      socket.on('error', noop)
      const closed = new Promise((resolve) => socket.on('close', () => resolve('closed')))
      socket.write(
        'GET /ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
          'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
      )
      const outcome = await Promise.race([
        closed,
        new Promise((resolve) => setTimeout(() => resolve('still open'), 1000)),
      ])
      socket.destroy()
      expect(outcome).toBe('closed')
      expect(received).toMatch(/^HTTP\/1\.1 401 Unauthorized\r\n/u)
      expect(received).not.toContain('no entry')
      expect(ran).toEqual([])
    },
  )
})

describe('MoostWs lifecycle', () => {
  beforeEach(() => {
    clearGlobalWooks()
  })

  it('app.dispose() finishes with a client connected, HTTP adapter first', async () => {
    const disposed: string[] = []

    @Controller()
    class Ctrl {
      constructor(@Inject('WooksWs') private ws: WooksWs) {}

      @Upgrade('ws')
      upgrade() {
        return this.ws.upgrade()
      }

      @MoostDispose()
      release() {
        disposed.push('hook')
      }
    }

    const { socket, closed } = await connect(await boot(Ctrl))
    const outcome = await Promise.race([
      app.dispose().then(() => 'disposed'),
      new Promise((resolve) => setTimeout(() => resolve('pending'), 2000)),
    ])
    socket.close()
    expect(outcome).toBe('disposed')
    expect(await closed).toMatchObject({ code: 1001 })
    expect(disposed).toEqual(['hook'])
  })

  it('reports where @Connect / @Disconnect handlers are registered', async () => {
    @Controller()
    class Ctrl {
      @Connect()
      connect() {}

      @Disconnect()
      disconnect() {}
    }

    await boot(Ctrl)
    const overview = app.getControllersOverview().find((c) => c.type.name === 'Ctrl')!
    expect(overview.handlers.map((h) => [h.type, h.registeredAs.map((r) => r.path)])).toEqual([
      ['WS_CONNECT', ['__ws_connect__']],
      ['WS_DISCONNECT', ['__ws_disconnect__']],
    ])
    await app.dispose()
  })
})
