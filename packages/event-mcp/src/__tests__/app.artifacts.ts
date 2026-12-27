import type { AddressInfo } from 'node:net'

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { MoostHttp } from '@moostjs/event-http'
import { clearGlobalWooks, Controller, definePipeFn, Moost, TPipePriority } from 'moost'
import type { TMoostAdapter } from 'moost'
import { afterEach, beforeEach, vi } from 'vitest'
import type { Mock } from 'vitest'

import { Mcp } from '../entry'
import { MoostMcp } from '../event-mcp'
import type { TMoostMcpOptions } from '../types'
import { buildJsonSchema } from './model.artifacts'

type TLevel = 'fatal' | 'error' | 'warn' | 'log' | 'info' | 'debug' | 'trace'

export const log: Record<TLevel, Mock> = {
  fatal: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  log: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  trace: vi.fn(),
}

/** What `validatorPipe()` of `@atscript/moost-validator` does. */
export const validatorPipe = () =>
  definePipeFn<any>((value, metas) => {
    const type = metas.targetMeta?.type as any
    if (type?.__is_atscript_annotated_type) {
      type.validator().validate(value)
    }
    return value
  }, TPipePriority.VALIDATE)

const cleanups: (() => unknown)[] = []

beforeEach(() => {
  clearGlobalWooks()
  vi.clearAllMocks()
})

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup()
  }
})

@Controller()
class Entry {
  @Mcp()
  mcp() {}
}

export interface TBootOptions extends Partial<TMoostMcpOptions> {
  /** Before the app starts: global interceptors, more adapters. */
  setup?: (app: Moost) => unknown
  globalPrefix?: string
  /** Without the HTTP adapter. */
  noHttp?: boolean
  /** The controller with `@Mcp()`. Default: one without guards, at `/mcp`. */
  entry?: Function
}

/** An app with tools that is not listening. */
export async function boot(controllers: Function | Function[], opts: TBootOptions = {}) {
  const { setup, globalPrefix, noHttp, entry = Entry, ...mcpOptions } = opts
  const app = new Moost({ logger: log, globalPrefix })
  const http = new MoostHttp({ logger: log })
  const mcp = new MoostMcp({
    name: 'Test app',
    jsonSchema: buildJsonSchema,
    ...mcpOptions,
  })
  // before the HTTP adapter: the order must not matter
  app.adapter(mcp)
  if (!noHttp) {
    app.adapter(http as TMoostAdapter<any>)
  }
  app.applyGlobalPipes(validatorPipe())
  app.registerControllers(entry, ...[controllers].flat())
  await setup?.(app)
  await app.init()
  return { app, http, mcp }
}

/** The same app on a real port. */
export async function start(controllers: Function | Function[], opts: TBootOptions = {}) {
  const booted = await boot(controllers, opts)
  await booted.http.listen(0, '127.0.0.1')
  cleanups.push(() => booted.app.dispose())
  const { port } = booted.http.getHttpApp().getServer()!.address() as AddressInfo
  return { ...booted, origin: `http://127.0.0.1:${port}`, url: `http://127.0.0.1:${port}/mcp` }
}

export async function connect(url: string, mode: string, headers?: Record<string, string>) {
  const client = new Client(
    { name: 'test-client', version: '9.9.9' },
    { versionNegotiation: { mode: mode === 'legacy' ? 'legacy' : { pin: mode } } },
  )
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }),
  )
  cleanups.push(() => client.close())
  return client
}

/** One message of the protocol 2025-11-25, by hand. */
export function post(url: string, message: object, headers?: Record<string, string>) {
  return fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...message }),
  })
}

export const callOf = (name: string, args?: object) => ({
  method: 'tools/call',
  params: { name, arguments: args },
})

export async function statusOf(...args: Parameters<typeof post>) {
  const response = await post(...args)
  return response.status
}
