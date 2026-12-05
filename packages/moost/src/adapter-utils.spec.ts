// oxlint-disable require-await
import {
  ContextInjector,
  createEventContext,
  current,
  replaceContextInjector,
  resetContextInjector,
} from '@wooksjs/event-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TInterceptorDef } from './decorators'
import type { TInterceptorDefFactory } from './decorators/interceptor.decorator'
import { defineMoostEventHandler } from './adapter-utils'
import { registerEventScope, useScopeId } from './event-scope'
import { InterceptorHandler } from './interceptor-handler'
import { getMoostInfact } from './metadata/infact'

const testLogger = { info() {}, warn() {}, error() {}, debug() {} }

/**
 * Runs `handler` in a fresh event whose DI scope is registered — as after a `FOR_EVENT`
 * resolution (the lifecycle registers its scope on demand) — so the lifecycle's release of
 * the scope shows on `infact.unregisterScope`.
 */
const inRegisteredScope = <R>(handler: () => R): R =>
  createEventContext({ logger: testLogger }, () => {
    registerEventScope(useScopeId())
    return handler()
  })

interface TCiCall {
  name: string
  attributes?: Record<string, string | number | boolean>
}

interface THookCall {
  method: string
  name: string
}

function createSpyCi() {
  const spyCi = Object.assign(new ContextInjector<string>(), {
    withCalls: [] as TCiCall[],
    hookCalls: [] as THookCall[],
  })
  spyCi.with = function <T>(name: string, ...args: unknown[]): T {
    if (typeof args[0] === 'function') {
      this.withCalls.push({ name })
      return (args[0] as () => T)()
    }
    this.withCalls.push({
      name,
      attributes: args[0] as Record<string, string | number | boolean>,
    })
    return (args[1] as () => T)()
  }
  spyCi.hook = function (method: string, name: string) {
    this.hookCalls.push({ method, name })
  }
  return spyCi
}

describe('defineMoostEventHandler', () => {
  const infact = getMoostInfact()

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('scope cleanup', () => {
    it('gives a child event context its own scope id instead of inheriting it', () => {
      createEventContext({ logger: testLogger }, () => {
        const parent = current()
        const parentId = useScopeId()
        createEventContext({ logger: testLogger, parent }, () => {
          expect(useScopeId()).not.toBe(parentId)
          expect(useScopeId()).toBe(useScopeId())
        })
        expect(useScopeId(parent)).toBe(parentId)
      })
    })

    it('must call unscope when getControllerInstance throws', () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () => undefined,
        getControllerInstance: () => {
          throw new Error('controller instantiation failed')
        },
      })

      expect(() => inRegisteredScope(handler)).toThrow('controller instantiation failed')

      expect(unregisterSpy).toHaveBeenCalled()
    })

    it('must call unscope when getIterceptorHandler throws', () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () => {
          throw new Error('interceptor handler failed')
        },
        getControllerInstance: () => ({}),
      })

      expect(() => inRegisteredScope(handler)).toThrow('interceptor handler failed')

      expect(unregisterSpy).toHaveBeenCalled()
    })

    it('must call unscope when hooks.init throws', () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () => undefined,
        getControllerInstance: () => ({}),
        hooks: {
          init: () => {
            throw new Error('hook init failed')
          },
        },
      })

      expect(() => inRegisteredScope(handler)).toThrow('hook init failed')

      expect(unregisterSpy).toHaveBeenCalled()
    })

    it('must not call unscope when manualUnscope is true', () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        manualUnscope: true,
        getIterceptorHandler: () => undefined,
        getControllerInstance: () => {
          throw new Error('controller instantiation failed')
        },
      })

      expect(() => inRegisteredScope(handler)).toThrow('controller instantiation failed')

      // with manualUnscope, the outer catch should not call unscope
      expect(unregisterSpy).not.toHaveBeenCalled()
    })

    it('must call unscope on successful handler execution', async () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')

      const instance = {
        myMethod() {
          return 'ok'
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () => undefined,
        getControllerInstance: () => instance,
        controllerMethod: 'myMethod' as keyof typeof instance,
      })

      const result = await inRegisteredScope(handler)

      expect(result).toBe('ok')
      expect(unregisterSpy).toHaveBeenCalled()
    })

    it('manualUnscope: an early adapter unscope waits for the running handler', async () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')
      let adapterUnscope!: () => void
      const running = Promise.withResolvers<string>()

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        manualUnscope: true,
        hooks: { init: ({ unscope }) => void (adapterUnscope = unscope) },
        getIterceptorHandler: () => undefined,
        getControllerInstance: () => ({ run: () => running.promise }),
        controllerMethod: 'run' as never,
      })

      const result = inRegisteredScope(handler)
      adapterUnscope() // e.g. the client disconnected mid-handler
      adapterUnscope() // idempotent
      expect(unregisterSpy).not.toHaveBeenCalled()
      running.resolve('ok')
      expect(await result).toBe('ok')
      expect(unregisterSpy).toHaveBeenCalledTimes(1)
    })

    it('manualUnscope: a settled handler keeps the scope until the adapter unscopes', async () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')
      let adapterUnscope!: () => void

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        manualUnscope: true,
        hooks: { init: ({ unscope }) => void (adapterUnscope = unscope) },
        getIterceptorHandler: () => undefined,
        getControllerInstance: async () => ({ run: () => 'ok' }),
        controllerMethod: 'run' as never,
      })

      expect(await inRegisteredScope(handler)).toBe('ok')
      expect(unregisterSpy).not.toHaveBeenCalled()
      adapterUnscope()
      expect(unregisterSpy).toHaveBeenCalledTimes(1)
    })

    it.each([
      [
        'an async controller instantiation',
        {
          getControllerInstance: async () => {
            throw new Error('boom')
          },
        },
      ],
      [
        'an async init hook',
        {
          hooks: {
            init: async () => {
              throw new Error('boom')
            },
          },
          getControllerInstance: () => ({}),
        },
      ],
    ])('must release the scope when %s rejects', async (_, opts) => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () => undefined,
        ...opts,
      })

      await expect(inRegisteredScope(handler)).rejects.toThrow('boom')
      expect(unregisterSpy).toHaveBeenCalledTimes(1)
    })

    it('must release the scope when an after interceptor throws for an async handler', async () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')
      const def: TInterceptorDef = {
        after: () => {
          throw new Error('after boom')
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () =>
          new InterceptorHandler([{ handler: def, name: 'After', spanName: 'Interceptor:After' }]),
        getControllerInstance: async () => ({ run: async () => 'ok' }),
        controllerMethod: 'run' as never,
      })

      await expect(inRegisteredScope(handler)).rejects.toThrow('after boom')
      expect(unregisterSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('interceptor error propagation', () => {
    it('must propagate error thrown during interceptor init (manualUnscope)', () => {
      const guardError = new Error('Invalid JWT token (CLASS)')
      ;(guardError as { statusCode?: number }).statusCode = 401

      // Factory that throws during init
      const throwingFactory = () => {
        throw guardError
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        manualUnscope: true,
        getIterceptorHandler: () =>
          new InterceptorHandler([{ handler: throwingFactory, name: 'JwtGuard' }]),
        getControllerInstance: () => ({ myMethod: () => 'ok' }),
        controllerMethod: 'myMethod' as never,
      })

      expect(() => createEventContext({ logger: testLogger }, handler)).toThrow(guardError)
    })

    it('must propagate error thrown during interceptor init (auto unscope)', () => {
      const unregisterSpy = vi.spyOn(infact, 'unregisterScope')
      const guardError = new Error('Forbidden')

      // Factory that throws during init
      const throwingFactory = () => {
        throw guardError
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        getIterceptorHandler: () =>
          new InterceptorHandler([{ handler: throwingFactory, name: 'Guard' }]),
        getControllerInstance: () => ({ myMethod: () => 'ok' }),
        controllerMethod: 'myMethod' as never,
      })

      expect(() => inRegisteredScope(handler)).toThrow('Forbidden')

      expect(unregisterSpy).toHaveBeenCalled()
    })

    it('must propagate interceptor init error with onError handlers registered', () => {
      const guardError = new Error('Unauthorized')
      const onErrorSpy = vi.fn()

      // First interceptor registers an onError handler via TInterceptorDef
      const firstDef = { error: onErrorSpy }

      // Second interceptor (factory) throws during init
      const throwingFactory = () => {
        throw guardError
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        manualUnscope: true,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: firstDef, name: 'LogInterceptor' },
            { handler: throwingFactory, name: 'JwtGuard' },
          ]),
        getControllerInstance: () => ({ myMethod: () => 'ok' }),
        controllerMethod: 'myMethod' as never,
      })

      expect(() => createEventContext({ logger: testLogger }, handler)).toThrow('Unauthorized')

      // the onError handler from the first interceptor should have been called
      expect(onErrorSpy).toHaveBeenCalledWith(guardError, expect.any(Function), guardError)
    })
  })

  describe('a raised value that is not a plain error', () => {
    // WHY: the lifecycle marks a raised response internally and throws it once at the end. It
    // must reach the caller as thrown: a thrown promise is not adopted (it rejects with the
    // promise itself, and a pending one doesn't hang the event), and a thrown NaN still throws.
    const handlerFor = (run: () => unknown, end?: () => unknown) =>
      defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/raised',
        handlerType: 'HTTP',
        controllerMethod: 'run' as never,
        getControllerInstance: () => ({ run }),
        getIterceptorHandler: () => undefined,
        hooks: end ? { end } : undefined,
      })

    it('throws a NaN thrown by a sync handler', () => {
      const handler = handlerFor(() => {
        // oxlint-disable-next-line no-throw-literal -- a non-Error throw on purpose
        throw Number.NaN
      })
      let caught: unknown
      try {
        createEventContext({ logger: testLogger }, handler)
      } catch (error) {
        caught = error
      }
      expect(Number.isNaN(caught)).toBe(true)
    })

    it('rejects with a pending promise an async handler throws', async () => {
      const pending = new Promise(() => {})
      const handler = handlerFor(async () => {
        throw pending
      })
      const result = createEventContext({ logger: testLogger }, handler) as Promise<unknown>
      // wrapped: a promise returned from a `then` callback would be adopted
      const settled = await result.then(
        () => ({ error: 'resolved' as unknown }),
        (error: unknown) => ({ error }),
      )
      expect(settled.error).toBe(pending)
    })

    it('rejects with the thrown promise itself, not its rejection, after an async end', async () => {
      const inner = new Error('inner')
      const thrown = Promise.reject(inner)
      thrown.catch(() => {})
      const handler = handlerFor(
        () => {
          throw thrown
        },
        async () => {},
      )
      const result = createEventContext({ logger: testLogger }, handler) as Promise<unknown>
      // wrapped: a promise returned from a `then` callback would be adopted
      const settled = await result.then(
        () => ({ error: 'resolved' as unknown }),
        (error: unknown) => ({ error }),
      )
      expect(settled.error).toBe(thrown)
    })
  })

  describe('error interceptor recovery', () => {
    it('must resolve with replied value when onError interceptor recovers (sync)', async () => {
      const def: TInterceptorDef = {
        error: (_error, reply) => {
          reply('recovered')
        },
      }

      const instance = {
        fail() {
          throw new Error('handler failed')
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/fail',
        handlerType: 'HTTP',
        controllerMethod: 'fail' as keyof typeof instance,
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: def, name: 'Recover', spanName: 'Interceptor:Recover' },
          ]),
      })

      const result = await createEventContext({ logger: testLogger }, handler)

      expect(result).toBe('recovered')
    })

    it('must resolve with replied value when onError interceptor recovers (async)', async () => {
      const def: TInterceptorDef = {
        error: async (_error, reply) => {
          await Promise.resolve()
          reply({ status: 'fallback' })
        },
      }

      const instance = {
        async fail() {
          throw new Error('async handler failed')
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/fail-async',
        handlerType: 'HTTP',
        controllerMethod: 'fail' as keyof typeof instance,
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: def, name: 'Recover', spanName: 'Interceptor:Recover' },
          ]),
      })

      const result = await createEventContext({ logger: testLogger }, handler)

      expect(result).toEqual({ status: 'fallback' })
    })

    it('must still throw when onError interceptor does not reply', () => {
      const def: TInterceptorDef = {
        error: vi.fn(),
      }

      const handlerError = new Error('not recovered')
      const instance = {
        fail() {
          throw handlerError
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/fail-no-reply',
        handlerType: 'HTTP',
        controllerMethod: 'fail' as keyof typeof instance,
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: def, name: 'NoReply', spanName: 'Interceptor:NoReply' },
          ]),
      })

      expect(() => createEventContext({ logger: testLogger }, handler)).toThrow('not recovered')
      expect(def.error).toHaveBeenCalledWith(handlerError, expect.any(Function), handlerError)
    })

    it('a before reply whose after chain ends raised runs the error hooks, end and log once', () => {
      // WHY: a sync before reply used to re-enter the interceptor catch with the error its after
      // chain raised, so the error hooks, `end` and the log ran a second time.
      const calls: string[] = []
      const boom = new Error('boom')
      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/overtaken',
        handlerType: 'HTTP',
        logErrors: true,
        controllerMethod: 'run' as never,
        getControllerInstance: () => ({ run: () => 'handler' }),
        getIterceptorHandler: () =>
          new InterceptorHandler([
            {
              handler: {
                after: () => calls.push('outer.after'),
                error: (e) => calls.push(`outer.error:${(e as Error).message}`),
              },
              name: 'Outer',
              spanName: 'Interceptor:Outer',
            },
            {
              handler: {
                before: (reply) => reply('overtaken'),
                after: () => {
                  calls.push('inner.after')
                  throw boom
                },
                error: (e) => calls.push(`inner.error:${(e as Error).message}`),
              },
              name: 'Inner',
              spanName: 'Interceptor:Inner',
            },
          ]),
        hooks: { end: () => calls.push('end') },
      })
      const logger = { ...testLogger, error: (m: unknown) => calls.push(`log:${String(m)}`) }

      expect(() => createEventContext({ logger }, handler)).toThrow(boom)
      expect(calls).toEqual(['inner.after', 'outer.error:boom', 'log:Error: boom', 'end'])
    })

    it('an async before reply whose after chain ends raised runs them once too', async () => {
      // WHY: the sync and async reply paths must agree — one run of the error hooks, `end`
      // and the log, the raised error rejected to the caller.
      const calls: string[] = []
      const boom = new Error('boom')
      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/overtaken-async',
        handlerType: 'HTTP',
        logErrors: true,
        controllerMethod: 'run' as never,
        getControllerInstance: () => ({ run: () => 'handler' }),
        getIterceptorHandler: () =>
          new InterceptorHandler([
            {
              handler: {
                error: (e) => calls.push(`outer.error:${(e as Error).message}`),
              },
              name: 'Outer',
              spanName: 'Interceptor:Outer',
            },
            {
              handler: {
                before: async (reply) => reply('overtaken'),
                after: () => {
                  calls.push('inner.after')
                  throw boom
                },
              },
              name: 'Inner',
              spanName: 'Interceptor:Inner',
            },
          ]),
        hooks: { end: () => calls.push('end') },
      })
      const logger = { ...testLogger, error: (m: unknown) => calls.push(`log:${String(m)}`) }

      await expect(createEventContext({ logger }, handler) as Promise<unknown>).rejects.toBe(boom)
      expect(calls).toEqual(['inner.after', 'outer.error:boom', 'log:Error: boom', 'end'])
    })

    it('an end hook that throws after a sync before reply runs once', () => {
      // WHY: `end` threw into the interceptor catch on this path, which ran `end` again.
      const endError = new Error('end failed')
      const end = vi.fn(() => {
        throw endError
      })
      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/overtaken-end',
        handlerType: 'HTTP',
        controllerMethod: 'run' as never,
        getControllerInstance: () => ({ run: () => 'handler' }),
        getIterceptorHandler: () =>
          new InterceptorHandler([
            {
              handler: { before: (reply) => reply('overtaken') },
              name: 'Replier',
              spanName: 'Interceptor:Replier',
            },
          ]),
        hooks: { end },
      })

      expect(() => createEventContext({ logger: testLogger }, handler)).toThrow(endError)
      expect(end).toHaveBeenCalledTimes(1)
    })

    it.each(['sync before reply', 'async before reply', 'handler return'] as const)(
      'an Error that entered the after chain as a %s and an error hook rethrows is logged once',
      async (entry) => {
        // WHY: the value entered the chain returned, not raised, so nothing logged it on entry;
        // an error hook rethrowing the same object raises it, and it must be logged then.
        const calls: string[] = []
        const denied = new Error('denied')
        const replier = {
          handler: {
            before:
              entry === 'sync before reply'
                ? (reply: (r: unknown) => void) => reply(denied)
                : async (reply: (r: unknown) => void) => reply(denied),
          },
          name: 'Replier',
          spanName: 'Interceptor:Replier',
        }
        const handler = defineMoostEventHandler({
          loggerTitle: 'test',
          targetPath: '/rethrown',
          handlerType: 'HTTP',
          logErrors: true,
          controllerMethod: 'run' as never,
          getControllerInstance: () => ({
            run: () => (entry === 'handler return' ? denied : 'handler'),
          }),
          getIterceptorHandler: () =>
            new InterceptorHandler([
              {
                handler: {
                  error: (e) => {
                    calls.push(`rethrow:${(e as Error).message}`)
                    throw e
                  },
                },
                name: 'Rethrower',
                spanName: 'Interceptor:Rethrower',
              },
              ...(entry === 'handler return' ? [] : [replier]),
            ]),
          hooks: { end: () => calls.push('end') },
        })
        const logger = { ...testLogger, error: (m: unknown) => calls.push(`log:${String(m)}`) }

        await expect(
          Promise.resolve().then(() => createEventContext({ logger }, handler)),
        ).rejects.toBe(denied)
        expect(calls).toEqual(['rethrow:denied', 'log:Error: denied', 'end'])
      },
    )
  })

  describe('context injector replaced after the handler was defined', () => {
    afterEach(() => {
      resetContextInjector()
    })

    it('a bound handler uses the injector installed later (read per event)', () => {
      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/late',
        handlerType: 'HTTP',
        controllerMethod: 'run' as never,
        getControllerInstance: () => ({ run: () => 'ok' }),
        getIterceptorHandler: () => undefined,
      })
      expect(createEventContext({ logger: testLogger }, handler)).toBe('ok')

      const spyCi = createSpyCi()
      replaceContextInjector(spyCi as unknown as ContextInjector<string>)
      expect(createEventContext({ logger: testLogger }, handler)).toBe('ok')
      expect(spyCi.hookCalls).toEqual([{ method: 'HTTP', name: 'Controller:registered' }])
      expect(spyCi.withCalls.map((c) => c.name)).toEqual(['Handler:/late'])
    })
  })

  describe('CI instrumentation', () => {
    let spyCi: ReturnType<typeof createSpyCi>

    beforeEach(() => {
      spyCi = createSpyCi()
      replaceContextInjector(spyCi as unknown as ContextInjector<string>)
    })

    afterEach(() => {
      resetContextInjector()
      vi.restoreAllMocks()
    })

    it('must fire all CI stages for static interceptor with before, after, args, and handler', async () => {
      const beforeFn = vi.fn()
      const afterFn = vi.fn()
      const def: TInterceptorDef = { before: beforeFn, after: afterFn }

      const instance = {
        myMethod(...args: unknown[]) {
          return `result:${args.join(',')}`
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test/path',
        handlerType: 'HTTP',
        controllerMethod: 'myMethod' as keyof typeof instance,
        controllerName: 'TestCtrl',
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([{ handler: def, name: 'Guard', spanName: 'Interceptor:Guard' }]),
        resolveArgs: () => ['a', 'b'],
      })

      const result = await createEventContext({ logger: testLogger }, handler)

      expect(result).toBe('result:a,b')
      expect(beforeFn).toHaveBeenCalledOnce()
      expect(afterFn).toHaveBeenCalledOnce()

      expect(spyCi.hookCalls).toEqual([{ method: 'HTTP', name: 'Controller:registered' }])

      expect(spyCi.withCalls).toEqual([
        { name: 'Interceptors:before' },
        { name: 'Interceptor:Guard', attributes: { 'moost.interceptor.stage': 'before' } },
        { name: 'Arguments:resolve' },
        {
          name: 'Handler:/test/path',
          attributes: { 'moost.handler': 'myMethod', 'moost.controller': 'TestCtrl' },
        },
        { name: 'Interceptors:after' },
        { name: 'Interceptor:Guard', attributes: { 'moost.interceptor.stage': 'after' } },
      ])
    })

    it('must fire factory init + before spans for class-based interceptor with arg resolution', async () => {
      const interceptorBeforeArgs = vi.fn(() => ['resolved-arg'])
      const beforeLogic = vi.fn()
      const interceptorAfterArgs = vi.fn(() => ['after-arg'])
      const afterLogic = vi.fn()

      // Simulates a class-based interceptor: factory creates instance, resolves args for methods
      const factory: TInterceptorDefFactory = () => ({
        before: () => {
          const args = interceptorBeforeArgs()
          beforeLogic(...args)
        },
        after: (response) => {
          const args = interceptorAfterArgs()
          afterLogic(...args, response)
        },
      })

      const instance = { handle: () => 'ok' }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/class-int',
        handlerType: 'HTTP',
        controllerMethod: 'handle' as keyof typeof instance,
        controllerName: 'Ctrl',
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: factory, name: 'ClassInt', spanName: 'Interceptor:ClassInt' },
          ]),
        resolveArgs: () => [],
      })

      const result = await createEventContext({ logger: testLogger }, handler)

      expect(result).toBe('ok')

      // Interceptor arg resolvers must have been called
      expect(interceptorBeforeArgs).toHaveBeenCalledOnce()
      expect(beforeLogic).toHaveBeenCalledWith('resolved-arg')
      expect(interceptorAfterArgs).toHaveBeenCalledOnce()
      expect(afterLogic).toHaveBeenCalledWith('after-arg', 'ok')

      expect(spyCi.withCalls).toEqual([
        { name: 'Interceptors:before' },
        // def.before call (arg resolution + logic happens inside)
        { name: 'Interceptor:ClassInt', attributes: { 'moost.interceptor.stage': 'before' } },
        { name: 'Arguments:resolve' },
        {
          name: 'Handler:/class-int',
          attributes: { 'moost.handler': 'handle', 'moost.controller': 'Ctrl' },
        },
        { name: 'Interceptors:after' },
        // def.after call (arg resolution + logic happens inside)
        { name: 'Interceptor:ClassInt', attributes: { 'moost.interceptor.stage': 'after' } },
      ])
    })

    it('must fire onError interceptor stage when handler throws', async () => {
      const afterFn = vi.fn()
      const onErrorArgs = vi.fn(() => ['err-context'])
      const onErrorLogic = vi.fn()
      const def: TInterceptorDef = {
        before: vi.fn(),
        after: afterFn,
        error: (error, _reply) => {
          const args = onErrorArgs()
          onErrorLogic(error, ...args)
        },
      }

      const handlerError = new Error('handler failed')
      const instance = {
        fail() {
          throw handlerError
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/fail',
        handlerType: 'HTTP',
        controllerMethod: 'fail' as keyof typeof instance,
        controllerName: 'Ctrl',
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: def, name: 'ErrorInt', spanName: 'Interceptor:ErrorInt' },
          ]),
        resolveArgs: () => [],
      })

      expect(() => createEventContext({ logger: testLogger }, handler)).toThrow('handler failed')

      // after must NOT fire, onError must fire
      expect(afterFn).not.toHaveBeenCalled()
      expect(onErrorArgs).toHaveBeenCalledOnce()
      expect(onErrorLogic).toHaveBeenCalledWith(handlerError, 'err-context')

      expect(spyCi.withCalls).toEqual([
        { name: 'Interceptors:before' },
        { name: 'Interceptor:ErrorInt', attributes: { 'moost.interceptor.stage': 'before' } },
        { name: 'Arguments:resolve' },
        {
          name: 'Handler:/fail',
          attributes: { 'moost.handler': 'fail', 'moost.controller': 'Ctrl' },
        },
        { name: 'Interceptors:after' },
        { name: 'Interceptor:ErrorInt', attributes: { 'moost.interceptor.stage': 'onError' } },
      ])
    })

    it('must fire factory + onError for class-based interceptor when handler throws', async () => {
      const errorArgs = vi.fn(() => ['error-ctx'])
      const errorLogic = vi.fn()

      const factory: TInterceptorDefFactory = () => ({
        error: (error) => {
          const args = errorArgs()
          errorLogic(error, ...args)
        },
      })

      const handlerError = new Error('boom')
      const instance = {
        boom() {
          throw handlerError
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/boom',
        handlerType: 'HTTP',
        controllerMethod: 'boom' as keyof typeof instance,
        controllerName: 'Ctrl',
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([
            { handler: factory, name: 'ClassErr', spanName: 'Interceptor:ClassErr' },
          ]),
      })

      expect(() => createEventContext({ logger: testLogger }, handler)).toThrow('boom')

      expect(errorArgs).toHaveBeenCalledOnce()
      expect(errorLogic).toHaveBeenCalledWith(handlerError, 'error-ctx')

      expect(spyCi.withCalls).toEqual([
        { name: 'Interceptors:before' },
        {
          name: 'Handler:/boom',
          attributes: { 'moost.handler': 'boom', 'moost.controller': 'Ctrl' },
        },
        { name: 'Interceptors:after' },
        { name: 'Interceptor:ClassErr', attributes: { 'moost.interceptor.stage': 'onError' } },
      ])
    })

    it('must work correctly without CI (null injector)', async () => {
      resetContextInjector()

      const beforeFn = vi.fn()
      const afterFn = vi.fn()
      const def: TInterceptorDef = { before: beforeFn, after: afterFn }

      const instance = {
        myMethod() {
          return 'result'
        },
      }

      const handler = defineMoostEventHandler({
        loggerTitle: 'test',
        targetPath: '/test',
        handlerType: 'HTTP',
        controllerMethod: 'myMethod' as keyof typeof instance,
        controllerName: 'Ctrl',
        getControllerInstance: () => instance,
        getIterceptorHandler: () =>
          new InterceptorHandler([{ handler: def, name: 'Guard', spanName: 'Interceptor:Guard' }]),
        resolveArgs: () => ['arg1'],
      })

      const result = await createEventContext({ logger: testLogger }, handler)

      expect(result).toBe('result')
      expect(beforeFn).toHaveBeenCalledOnce()
      expect(afterFn).toHaveBeenCalledOnce()
    })
  })
})
