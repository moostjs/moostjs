// oxlint-disable max-classes-per-file -- one isolated controller per test case
import { createWfApp, useWfState } from '@wooksjs/event-wf'
import type { TWorkflowSchema } from '@wooksjs/event-wf'
import { clearGlobalWooks, Controller, Moost } from 'moost'
import { beforeEach, describe, expect, it } from 'vitest'

import { Step, Workflow, WorkflowParam, WorkflowSchema } from './decorators'
import { MoostWf } from './event-wf'
import { runToEnd } from './step-input.artifacts'

let seen: unknown[]
beforeEach(() => {
  clearGlobalWooks()
  seen = []
})

const SCHEMA: TWorkflowSchema<any> = [
  { id: 'ask', input: { channel: 'email', lang: 'en' } },
  { id: 'say', input: 'hello' },
  'say',
]

@Controller()
class Flows {
  @Step('ask')
  ask(@WorkflowParam('input') input: { name?: string }) {
    seen.push(input)
    return input.name ? undefined : { inputRequired: 'name' }
  }

  @Step('say')
  say(@WorkflowParam('input') input: unknown) {
    seen.push(input, useWfState().input())
  }

  @Workflow('flow')
  @WorkflowSchema(SCHEMA)
  flow() {}

  @Workflow('second')
  @WorkflowSchema([{ id: 'say', input: 'declared' }])
  second() {}
}

async function moostWf() {
  const app = new Moost()
  const wf = new MoostWf()
  app.adapter(wf)
  app.registerControllers(Flows)
  await app.init()
  return wf
}

describe('input declared in a workflow schema', () => {
  it('reaches the step, with the input of the run over it', async () => {
    const wf = await moostWf()
    const paused = await wf.start('flow', {}, { input: { lang: 'fr' } })
    await wf.resume(paused.state, { input: { name: 'Ann' } })
    expect(seen).toEqual([
      { channel: 'email', lang: 'fr' },
      { channel: 'email', lang: 'en', name: 'Ann' },
      'hello',
      'hello',
      undefined,
      undefined,
    ])
  })

  it('gives way to an input of the run that is not an object', async () => {
    const wf = await moostWf()
    await wf.start('second', {}, { input: 'given' })
    await wf.start('second', {})
    expect(seen).toEqual(['given', 'given', 'declared', 'declared'])
  })

  it('is what a plain wooks step gets', async () => {
    const wf = await moostWf()
    const paused = await wf.start('flow', {}, { input: { lang: 'fr' } })
    await wf.resume(paused.state, { input: { name: 'Ann' } })
    const viaMoost = seen.filter((_, i) => i !== 3 && i !== 5) // `say` tells it twice

    clearGlobalWooks()
    seen = []
    const app = createWfApp<any>()
    app.step<any>('ask', {
      handler: (_ctx, input) => {
        seen.push(input)
        return input.name ? undefined : { inputRequired: 'name' }
      },
    })
    app.step('say', { handler: (_ctx, input) => void seen.push(input) })
    app.flow('flow', SCHEMA)
    const plain = await app.start('flow', {}, { input: { lang: 'fr' } })
    await app.resume(plain.state, { input: { name: 'Ann' } })
    expect(viaMoost).toEqual(seen)
  })
})

it('a paused run is resumed in a loop, whatever input each round takes', async () => {
  expect(await runToEnd(await moostWf(), 'flow')).toBe(true)
})
