import { Readable } from 'node:stream'

import { HttpResponse, useResponse } from '@wooksjs/event-http'
import type { EventContext } from 'moost'
import {
  clearGlobalWooks,
  Controller,
  current,
  getMoostInfact,
  Injectable,
  Moost,
  registerEventScope,
  run,
  useControllerContext,
  useScopeId,
  withControllerContext,
} from 'moost'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Body, Get, Post } from './decorators'
import { MoostHttp } from './event-http'

@Injectable('FOR_EVENT')
class RequestPrincipal {
  readonly id = Math.random()
}

function resolvePrincipal() {
  return useControllerContext().instantiate(RequestPrincipal) as Promise<RequestPrincipal>
}

function makeProbe() {
  return {
    started: Promise.withResolvers<undefined>(),
    handlerDone: Promise.withResolvers<string>(),
    streamClosed: Promise.withResolvers<boolean>(),
    scopeAliveWhileStreaming: [] as boolean[],
    userOnClose: Promise.withResolvers<{ registered: boolean; principal: string }>(),
    closedEvent: Promise.withResolvers<EventContext>(),
  }
}
let probe = makeProbe()

function scopes() {
  return (getMoostInfact() as unknown as { scopes: Map<string, unknown> }).scopes
}

@Controller()
class ScopeController {
  @Post('after-body')
  async afterBody(@Body() body: { n: number }) {
    // The body has been consumed by now — the request stream has ended.
    await new Promise((resolve) => setTimeout(resolve, 5))
    const principal = await resolvePrincipal()
    return { n: body.n, principal: typeof principal.id }
  }

  @Post('slow')
  async slow(@Body() body: { n: number }) {
    const closed = Promise.withResolvers<undefined>()
    useResponse()
      .getRawRes(true)
      .once('close', () => closed.resolve(undefined))
    probe.started.resolve(undefined)
    await closed.promise // the client is gone before the handler finishes
    try {
      const principal = await resolvePrincipal()
      probe.handlerDone.resolve(typeof principal.id)
    } catch (error) {
      probe.handlerDone.resolve((error as Error).message)
    }
    return body
  }

  @Get('stream')
  stream() {
    return makeStream(5)
  }

  @Get('close-first')
  async closeFirst() {
    const id = useScopeId()
    const handler: { principal?: RequestPrincipal } = {}
    // registered before the event's first FOR_EVENT resolution
    useResponse().onClose(() => {
      const registered = scopes().has(id)
      void resolvePrincipal()
        .then((p) => (p === handler.principal ? 'same' : 'other'))
        .catch((error: Error) => error.message)
        .then((principal) => probe.userOnClose.resolve({ registered, principal }))
    })
    handler.principal = await resolvePrincipal()
    return 'ok'
  }

  @Get('direct')
  direct() {
    // registers its own scope directly and never resolves a FOR_EVENT class
    registerEventScope(useScopeId())
    return { registered: scopes().has(useScopeId()) }
  }

  @Get('shared-child')
  async sharedChild() {
    await withControllerContext({ name: 'other' }, 'check', resolvePrincipal)
    return { registered: scopes().has(useScopeId()) }
  }

  @Get('plain')
  plain() {
    // resolves nothing; the raw 'close' creates no wooks close watch for this response
    const ctx = current()
    const res = useResponse().getRawRes(true)
    res.once('close', () => probe.closedEvent.resolve(ctx))
    return 'ok'
  }

  @Post('stream')
  streamAfterBody(@Body() body: { chunks: number }) {
    return makeStream(body.chunks)
  }
}

@Injectable('FOR_EVENT')
@Controller('fe')
class ForEventController {
  @Get('')
  get() {
    return 'fe'
  }
}

function makeStream(chunks: number) {
  const ctx = current()
  const scopeId = useScopeId()
  let i = 0
  const stream = new Readable({
    read() {
      setTimeout(() => {
        // the event's DI scope is alive: a FOR_EVENT resolution in the event still works
        // (registering the scope on demand — released() then checks it is dropped again)
        void run(ctx, resolvePrincipal)
          .then(
            () => scopes().has(scopeId),
            () => false,
          )
          .then((alive) => {
            probe.scopeAliveWhileStreaming.push(alive)
            if (i === 1) {
              probe.started.resolve(undefined)
            }
            this.push(i++ < chunks ? `chunk-${i};` : null)
          })
      }, 5)
    },
  })
  stream.once('close', () => probe.streamClosed.resolve(stream.destroyed))
  return stream
}

describe('MoostHttp event DI scope on a real server', () => {
  let http: MoostHttp | undefined
  let base = ''
  let before = 0

  beforeEach(async () => {
    clearGlobalWooks() // a fresh Wooks per app: no routes shared with the previous one
    probe = makeProbe()
    const app = new Moost()
    http = new MoostHttp()
    app.adapter(http)
    app.registerControllers(ScopeController, ForEventController)
    await app.init()
    await http.listen(0, '127.0.0.1')
    const { port } = http.getHttpApp().getServer()!.address() as { port: number }
    base = `http://127.0.0.1:${port}`
    before = scopes().size
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await http?.onDispose()
    http = undefined
  })

  const released = () => vi.waitFor(() => expect(scopes().size).toBe(before))

  function post(path: string, body: unknown, signal?: AbortSignal) {
    return fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  }

  it('keeps FOR_EVENT dependencies resolvable after the request body was read', async () => {
    const res = await post('/after-body', { n: 7 })
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ n: 7, principal: 'number' })
    await released()
  })

  it('releases the event scope of an in-process request', async () => {
    const res = await http!.request(
      new Request('http://localhost/after-body', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ n: 2 }),
      }),
    )
    expect(res?.status).toBe(201)
    await released()
  })

  it('keeps the scope for a handler still running after the client aborted', async () => {
    const ac = new AbortController()
    const req = post('/slow', { n: 1 }, ac.signal).catch((error: Error) => error.name)
    await probe.started.promise
    ac.abort()
    expect(await req).toBe('AbortError')
    expect(await probe.handlerDone.promise).toBe('number')
    await released()
  })

  it.each([
    ['GET', () => fetch(`${base}/stream`)],
    ['POST', () => post('/stream', { chunks: 5 })],
  ])('keeps the scope alive until a streamed %s response is fully sent', async (_, send) => {
    const res = await send()
    expect(res.ok).toBe(true)
    expect(await res.text()).toBe('chunk-1;chunk-2;chunk-3;chunk-4;chunk-5;')
    expect(probe.scopeAliveWhileStreaming).not.toContain(false)
    await released()
  })

  it.each([
    ['GET', (signal: AbortSignal) => fetch(`${base}/stream`, { signal })],
    ['POST', (signal: AbortSignal) => post('/stream', { chunks: 1000 }, signal)],
  ])(
    'destroys the stream and releases the scope when the client aborts a streamed %s',
    async (_, send) => {
      const ac = new AbortController()
      const res = await send(ac.signal)
      expect(res.ok).toBe(true)
      await probe.started.promise
      ac.abort()
      expect(await probe.streamClosed.promise).toBe(true)
      await released()
    },
  )

  it('runs a response onClose registered before the first FOR_EVENT resolution while the scope is alive', async () => {
    // WHY: the close hold is attached when the scope registers, so a user callback added earlier
    // runs before the scope drops and can still resolve the event's FOR_EVENT instances (the
    // approved C1 ordering). Before, the adapter's release ran first: the scope was gone.
    const res = await fetch(`${base}/close-first`)
    expect(await res.text()).toBe('ok')
    expect(await probe.userOnClose.promise).toEqual({ registered: true, principal: 'same' })
    await released()
  })

  it.each([
    ['directly (registerEventScope(useScopeId()))', '/direct'],
    ['first by a scope-sharing withControllerContext() child', '/shared-child'],
  ])('releases a scope registered %s once the response closes', async (_, path) => {
    // WHY: every registration must attach the close hold, also a direct one and one made in a
    // scope-sharing child (the parent's callback runs there). Else the scope leaks.
    const res = await fetch(`${base}${path}`)
    expect(await res.json()).toEqual({ registered: true })
    await released()
  })

  it('a FOR_EVENT resolution after the response closed and the handler ended fails without leaking', async () => {
    // WHY: a scope registering after the close attaches its close hold to an already-closed
    // response, which must release it at once. Otherwise the late registration stays forever.
    const res = await fetch(`${base}/plain`)
    expect(await res.text()).toBe('ok')
    const ctx = await probe.closedEvent.promise
    await new Promise((resolve) => setImmediate(resolve))
    const late = await run(ctx, resolvePrincipal).catch((error: Error) => error.message)
    expect(late).toMatch(/The requested scope "[^"]+" isn't registered\./)
    expect(scopes().size).toBe(before)
  })

  it('attaches a response close listener only for events that register a DI scope', async () => {
    // WHY: the per-request close watch and listener are the cost C1 removes. A singleton route
    // and a 404 never register a scope, so they must not attach one; a FOR_EVENT route still does.
    const onClose = vi.spyOn(HttpResponse.prototype, 'onClose')
    const plain = await fetch(`${base}/plain`)
    expect(await plain.text()).toBe('ok')
    expect(onClose).not.toHaveBeenCalled()
    const missing = await fetch(`${base}/missing`)
    expect(missing.status).toBe(404)
    expect(onClose).not.toHaveBeenCalled()
    const forEvent = await fetch(`${base}/fe`)
    expect(await forEvent.text()).toBe('fe')
    expect(onClose).toHaveBeenCalledTimes(1)
    await released()
  })
})
