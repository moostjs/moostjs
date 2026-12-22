import {
  Before,
  clearGlobalWooks,
  Controller,
  defineBeforeInterceptor,
  Intercept,
  Interceptor,
  Moost,
  Overtake,
  TInterceptorPriority,
} from 'moost'
import type { TOvertakeFn } from 'moost'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  HandleStateStrategy,
  MoostWf,
  outletHttp,
  Step,
  StepRetriableError,
  StepTTL,
  WfStateStoreMemory,
  Workflow,
  WorkflowSchema,
} from './index'

const tick = () => new Promise((resolve) => setTimeout(resolve, 1))

@Interceptor(TInterceptorPriority.GUARD)
class SyncClassGuard {
  @Before()
  check(@Overtake() reply: TOvertakeFn) {
    reply(new Error('denied'))
  }
}

@Interceptor(TInterceptorPriority.GUARD)
class AsyncClassGuard {
  @Before()
  async check(@Overtake() reply: TOvertakeFn) {
    await tick()
    reply(new Error('denied'))
  }
}

const guards = {
  'sync function': defineBeforeInterceptor((reply) => {
    reply(new Error('denied'))
  }, TInterceptorPriority.GUARD),
  'async function': defineBeforeInterceptor(async (reply) => {
    await tick()
    reply(new Error('denied'))
  }, TInterceptorPriority.GUARD),
  'sync class': SyncClassGuard,
  'async class': AsyncClassGuard,
}

async function boot(controller: Function) {
  const wf = new MoostWf()
  const app = new Moost()
  app.adapter(wf)
  app.registerControllers(controller as never)
  await app.init()
  return wf
}

describe('a guard replying with an Error refuses a workflow event', () => {
  beforeEach(() => {
    clearGlobalWooks()
  })

  it.each(Object.entries(guards))('%s: the flow stops at the refused step', async (_n, guard) => {
    const ran: string[] = []

    @Controller()
    class Flows {
      @Step('ask')
      ask() {
        ran.push('ask')
        return ran.length > 1 ? undefined : outletHttp({ field: 'x' })
      }

      @Step('approve')
      @Intercept(guard)
      approve() {
        ran.push('approve')
      }

      @Step('pay')
      pay() {
        ran.push('pay')
      }

      @Workflow('direct')
      @WorkflowSchema(['approve', 'pay'])
      direct() {}

      @Workflow('resumed')
      @WorkflowSchema(['ask', 'approve', 'pay'])
      resumed() {}
    }

    const wf = await boot(Flows)
    await expect(wf.start('direct', {})).rejects.toThrow('denied')
    expect(ran).toEqual([])

    const state = new HandleStateStrategy({ store: new WfStateStoreMemory() })
    await expect(wf.mint({ wfid: 'direct', context: {}, state })).rejects.toThrow('denied')
    expect(ran).toEqual([])

    const paused = await wf.start('resumed', {})
    await expect(wf.resume(paused.state as never)).rejects.toThrow('denied')
    expect(ran).toEqual(['ask', 'ask'])
  })

  it.each(Object.entries(guards))('%s on @Workflow: no step runs', async (_n, guard) => {
    const ran: string[] = []

    @Controller()
    class Flows {
      @Step('pay')
      pay() {
        ran.push('pay')
      }

      @Workflow('flow')
      @WorkflowSchema(['pay'])
      @Intercept(guard)
      flow() {}
    }

    const wf = await boot(Flows)
    await expect(wf.start('flow', {})).rejects.toThrow('denied')
    expect(ran).toEqual([])
  })

  it('a returned StepRetriableError pauses the run like a thrown one', async () => {
    const pause = () =>
      new StepRetriableError(new Error('again'), [{ message: 'again' }], { field: 'x' })

    @Controller()
    class Flows {
      @Step('returned')
      @StepTTL(60_000)
      returned() {
        return pause()
      }

      @Step('thrown')
      @StepTTL(60_000)
      thrown() {
        throw pause()
      }

      @Workflow('returned')
      @WorkflowSchema(['returned'])
      a() {}

      @Workflow('thrown')
      @WorkflowSchema(['thrown'])
      b() {}
    }

    const wf = await boot(Flows)
    for (const id of ['returned', 'thrown']) {
      expect(await wf.start(id, {})).toMatchObject({
        finished: false,
        error: { message: 'again' },
        inputRequired: { field: 'x' },
        expires: expect.any(Number) as number,
        retry: expect.any(Function) as unknown,
      })
    }
  })
})
