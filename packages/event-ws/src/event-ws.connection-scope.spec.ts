import { MoostHttp, Upgrade } from '@moostjs/event-http'
import type { WooksWs } from '@wooksjs/event-ws'
import {
  clearGlobalWooks,
  Controller,
  getMoostInfact,
  Inherit,
  Inject,
  Injectable,
  Moost,
} from 'moost'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Connect, Disconnect, Message } from './decorators'
import { MoostWs } from './event-ws'
import { WsError } from './index'

const noop = () => {}
const logger = {
  log: noop,
  info: noop,
  debug: noop,
  trace: noop,
  warn: noop,
  fatal: noop,
  error: noop,
}

let created = 0

@Injectable('FOR_EVENT')
class Session {
  id = ++created
}

abstract class Base {
  constructor(@Inject('WooksWs') private ws: WooksWs) {}

  @Upgrade('ws')
  upgrade() {
    return this.ws.upgrade()
  }
}

let app: Moost

/** Opens a connection, sends one message if it is accepted, closes it. */
async function visit(controller: Function) {
  app = new Moost({ logger })
  const http = new MoostHttp({ logger })
  app.adapter(http)
  app.adapter(new MoostWs({ httpApp: http, wooksWs: { logger } }))
  app.registerControllers(controller as never)
  await app.init()
  await http.listen(0, '127.0.0.1')
  const { port } = http.getHttpApp().getServer()!.address() as { port: number }
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  const closed = new Promise((resolve) => {
    socket.addEventListener('close', resolve)
  })
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ event: 'm', path: '/say', id: 1 }))
  })
  socket.addEventListener('message', () => socket.close())
  await closed
}

describe('the FOR_EVENT scope of a connection', () => {
  const infact = getMoostInfact()
  const register = vi.spyOn(infact, 'registerScope')
  const unregister = vi.spyOn(infact, 'unregisterScope')
  const open = () => {
    const ended = new Set(unregister.mock.calls.map(([id]) => id))
    return register.mock.calls.filter(([id]) => !ended.has(id)).length
  }

  beforeEach(() => {
    clearGlobalWooks()
    created = 0
    register.mockClear()
    unregister.mockClear()
  })
  afterEach(async () => {
    await app.dispose()
  })

  it.each([
    ['sync', noop],
    ['async', () => new Promise((resolve) => setTimeout(resolve, 5))],
  ])('is shared by @Connect and @Disconnect, not by @Message (%s)', async (_name, wait) => {
    const seen: string[] = []

    @Injectable('FOR_EVENT')
    @Controller()
    class Ctrl extends Base {
      constructor(
        @Inject('WooksWs') ws: WooksWs,
        private session: Session,
      ) {
        super(ws)
      }

      @Connect()
      connect() {
        seen.push(`connect ${this.session.id}`)
        return wait()
      }

      @Message('m', 'say')
      say() {
        seen.push(`message ${this.session.id}`)
        return 'ok'
      }

      @Disconnect()
      disconnect() {
        seen.push(`disconnect ${this.session.id}`)
        return wait()
      }
    }

    await visit(Ctrl)
    await vi.waitFor(() => expect(seen).toHaveLength(3))
    const [connect, message, disconnect] = seen.map((s) => s.split(' ')[1])
    expect(disconnect).toBe(connect)
    expect(message).not.toBe(connect)
    await vi.waitFor(() => expect(open()).toBe(0))
  })

  it.each([
    [
      'refused, sync',
      () => {
        throw new WsError(401, 'no')
      },
      true,
    ],
    ['refused, async', () => Promise.reject(new WsError(401, 'no')), true],
    ['without a @Disconnect handler', noop, false],
  ])('ends with the connect event: %s', async (_name, onConnect, withDisconnect) => {
    @Injectable('FOR_EVENT')
    @Controller()
    class Ctrl extends Base {
      constructor(
        @Inject('WooksWs') ws: WooksWs,
        public session: Session,
      ) {
        super(ws)
      }

      @Connect()
      connect() {
        return onConnect() as unknown
      }

      @Message('m', 'say')
      say() {
        openAtMessage = open()
        return 'ok'
      }
    }
    @Inherit()
    @Injectable('FOR_EVENT')
    @Controller()
    class WithDisconnect extends Ctrl {
      @Disconnect()
      disconnect() {}
    }
    let openAtMessage: number | undefined
    await visit(withDisconnect ? WithDisconnect : Ctrl)
    expect(register).toHaveBeenCalled()
    // a refused connection gets no message; else only the scope of the message is open
    expect(openAtMessage).toBe(withDisconnect ? undefined : 1)
    await vi.waitFor(() => expect(open()).toBe(0))
  })
})
