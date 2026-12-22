// oxlint-disable max-classes-per-file -- one isolated controller / interceptor per test case
import { createEventContext } from '@wooksjs/event-core'
import { describe, expect, it, vi } from 'vitest'

import { defineMoostEventHandler } from '../adapter-utils'
import { useOvertake } from '../composables'
import type { TInterceptorDef, TOvertakeFn } from '../decorators'
import {
  After,
  Before,
  Controller,
  Inherit,
  Intercept,
  Interceptor,
  Overtake,
  TInterceptorPriority,
} from '../decorators'
import { defineAfterInterceptor, defineBeforeInterceptor } from '../define'
import { InterceptorHandler } from '../interceptor-handler'
import { boot, FakeGet, testLogger } from './fake-route.artifacts'

/** A value that arrives later, e.g. from an async cache. */
const later = async (value: unknown) => {
  await tick()
  return value
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 1))

describe('before hook: reply(undefined) is not a reply', () => {
  @Interceptor(TInterceptorPriority.BEFORE_GUARD)
  class SyncMiss {
    @Before()
    check(@Overtake() reply: TOvertakeFn) {
      reply(undefined)
    }
  }

  @Interceptor(TInterceptorPriority.BEFORE_GUARD)
  class AsyncMiss {
    @Before()
    async check(@Overtake() reply: TOvertakeFn) {
      await tick()
      reply(undefined)
    }
  }

  const misses = {
    'functional sync': defineBeforeInterceptor((reply) => {
      reply(undefined)
    }, TInterceptorPriority.BEFORE_GUARD),
    'functional async': defineBeforeInterceptor(async (reply) => {
      await tick()
      reply(undefined)
    }, TInterceptorPriority.BEFORE_GUARD),
    'class sync': SyncMiss,
    'class async': AsyncMiss,
    'promise, sync hook': defineBeforeInterceptor((reply) => {
      reply(later(undefined))
    }, TInterceptorPriority.BEFORE_GUARD),
    'promise, async hook': defineBeforeInterceptor(async (reply) => {
      await tick()
      reply(later(undefined))
    }, TInterceptorPriority.BEFORE_GUARD),
  }

  const passAsync = defineBeforeInterceptor(async () => {
    await tick()
  }, TInterceptorPriority.BEFORE_ALL)

  it.each(Object.entries(misses))('%s: the later guard runs and refuses', async (_name, miss) => {
    let handlerRan = false
    const refuse = defineBeforeInterceptor((reply) => {
      reply('refused')
    }, TInterceptorPriority.GUARD)

    @Controller()
    class Ctrl {
      @FakeGet('a')
      @Intercept(miss)
      @Intercept(refuse)
      a() {
        handlerRan = true
        return 'SECRET'
      }

      @FakeGet('b')
      @Intercept(miss)
      b() {
        return 'handler result'
      }

      @FakeGet('c')
      @Intercept(passAsync)
      @Intercept(miss)
      @Intercept(refuse)
      c() {
        handlerRan = true
        return 'SECRET'
      }
    }

    const { call } = await boot(Ctrl)
    expect(await call('/a')).toBe('refused')
    expect(await call('/c')).toBe('refused')
    expect(handlerRan).toBe(false)
    expect(await call('/b')).toBe('handler result')
  })

  it.each([undefined, later(undefined)])(
    'does not withdraw a reply already given',
    async (miss) => {
      const guard = defineBeforeInterceptor((reply) => {
        reply('refused')
        reply(miss)
      })

      @Controller()
      class Ctrl {
        @FakeGet('a')
        @Intercept(guard)
        a() {
          return 'SECRET'
        }
      }

      const { call } = await boot(Ctrl)
      expect(await call('/a')).toBe('refused')
    },
  )

  it('a promised reply answers or refuses with what it settles to', async () => {
    const promised = (value: unknown) =>
      defineBeforeInterceptor((reply) => {
        reply(value instanceof Error ? Promise.reject(value) : later(value))
      }, TInterceptorPriority.GUARD)
    const promisedError = defineBeforeInterceptor((reply) => {
      reply(later(new Error('denied')))
    }, TInterceptorPriority.GUARD)
    const next = vi.fn()

    @Controller()
    class Ctrl {
      @FakeGet('hit')
      @Intercept(promised('cached'))
      @Intercept(defineBeforeInterceptor(next))
      hit() {
        next()
      }

      @FakeGet('error')
      @Intercept(promisedError)
      @Intercept(defineBeforeInterceptor(next))
      error() {
        next()
      }

      @FakeGet('reject')
      @Intercept(passAsync)
      @Intercept(promised(new Error('denied')))
      @Intercept(defineBeforeInterceptor(next))
      reject() {
        next()
      }
    }

    const { call } = await boot(Ctrl)
    expect(await call('/hit')).toBe('cached')
    expect(await call('/error')).toEqual(new Error('denied'))
    await expect(call('/reject')).rejects.toThrow('denied')
    expect(next).not.toHaveBeenCalled()
  })
})

describe('useOvertake() works in every hook', () => {
  it('replies from hooks that take no reply argument', async () => {
    @Interceptor(TInterceptorPriority.GUARD)
    class ClassGuard {
      @Before()
      check() {
        useOvertake()('from class')
      }
    }
    const asyncGuard = defineBeforeInterceptor(async () => {
      await tick()
      useOvertake()('from async fn')
    })
    const fnGuard = defineBeforeInterceptor(() => {
      useOvertake()('from fn')
    })
    const wrap = defineAfterInterceptor((response) => {
      useOvertake()({ wrapped: response })
    })

    @Controller()
    class Ctrl {
      @FakeGet('class')
      @Intercept(ClassGuard)
      a() {}

      @FakeGet('async')
      @Intercept(asyncGuard)
      b() {}

      @FakeGet('fn')
      @Intercept(fnGuard)
      c() {}

      @FakeGet('after')
      @Intercept(wrap)
      d() {
        return 'handler result'
      }
    }

    const { call } = await boot(Ctrl)
    expect(await call('/class')).toBe('from class')
    expect(await call('/async')).toBe('from async fn')
    expect(await call('/fn')).toBe('from fn')
    expect(await call('/after')).toEqual({ wrapped: 'handler result' })
  })
})

describe('@Interceptor class: one hook method per phase, at least one', () => {
  it('refuses a second @Before at init, own or inherited', async () => {
    @Interceptor(TInterceptorPriority.GUARD)
    class Twice {
      @Before()
      first() {}

      @Before()
      second() {}
    }

    @Controller()
    class Ctrl {
      @FakeGet('a')
      @Intercept(Twice)
      a() {}
    }

    await expect(boot(Ctrl)).rejects.toThrow(/Twice.*@Before.*first.*second/)
  })

  it('refuses a class without a hook, e.g. a guard subclass without @Inherit()', async () => {
    @Interceptor(TInterceptorPriority.GUARD)
    class Guard {
      @Before()
      check() {
        useOvertake()('refused')
      }
    }

    @Interceptor(TInterceptorPriority.GUARD)
    class AdminGuard extends Guard {}

    @Inherit()
    class InheritingGuard extends Guard {}

    @Controller()
    class Unguarded {
      @FakeGet('a')
      @Intercept(AdminGuard)
      a() {}
    }

    @Controller()
    class Guarded {
      @FakeGet('a')
      @Intercept(InheritingGuard)
      a() {}
    }

    await expect(boot(Unguarded)).rejects.toThrow(/AdminGuard.*@Inherit\(\)/)
    const { call } = await boot(Guarded)
    expect(await call('/a')).toBe('refused')
  })

  it('accepts one method per phase and an overridden hook', async () => {
    @Interceptor(TInterceptorPriority.GUARD)
    class Base {
      @Before()
      check(): void {}

      @After()
      done() {}
    }

    @Interceptor(TInterceptorPriority.GUARD)
    class Sub extends Base {
      @Before()
      override check() {
        useOvertake()('sub')
      }
    }

    @Controller()
    class Ctrl {
      @FakeGet('a')
      @Intercept(Sub)
      a() {}
    }

    const { call } = await boot(Ctrl)
    expect(await call('/a')).toBe('sub')
  })
})

describe('defineMoostEventHandler({ throwErrorResponse })', () => {
  const refusal = new Error('refused')

  function run(def: TInterceptorDef, result: () => unknown, throwErrorResponse?: boolean) {
    const handler = defineMoostEventHandler({
      loggerTitle: 'test',
      targetPath: '/t',
      handlerType: 'TEST',
      throwErrorResponse,
      getIterceptorHandler: () =>
        new InterceptorHandler([{ handler: def, name: 'I', spanName: 'Interceptor:I' }]),
      getControllerInstance: () => ({ run: result }),
      controllerMethod: 'run' as never,
    })
    return createEventContext({ logger: testLogger }, handler)
  }

  const replySync: TInterceptorDef = { before: (reply) => reply(refusal) }
  const replyAsync: TInterceptorDef = {
    before: async (reply) => {
      await tick()
      reply(refusal)
    },
  }

  it('throws an Error a guard replied with, or the handler returned', async () => {
    expect(() => run(replySync, () => 'x', true)).toThrow(refusal)
    await expect(run(replyAsync, () => 'x', true)).rejects.toBe(refusal)
    expect(() => run({}, () => refusal, true)).toThrow(refusal)
    await expect(run({}, () => Promise.resolve(refusal), true)).rejects.toBe(refusal)
  })

  it('judges the final value: a recovering error hook wins', () => {
    const recovering: TInterceptorDef = {
      ...replySync,
      error: (error, reply) => reply({ handled: error.message }),
    }
    expect(run(recovering, () => 'x', true)).toEqual({ handled: 'refused' })
  })

  it('returns the Error as a value without the option', () => {
    expect(run(replySync, () => 'x')).toBe(refusal)
  })
})
