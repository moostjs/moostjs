import prompts from 'prompts'
import { expect, it, vi } from 'vitest'

import { getPrompts } from '../src/prompts'

vi.mock('prompts', () => ({ default: vi.fn(async () => ({})) }))

it('asks about workflows only for an HTTP app, the one that gets the example', async () => {
  const asked = async (type: 'http' | 'cli' | 'ws' | 'ssr', flags = {}) => {
    await getPrompts({ name: 'an-app', [type]: true, ...flags })
    const questions = vi.mocked(prompts).mock.lastCall![0] as {
      name: string
      type: (prev: unknown, values: object) => unknown
    }[]
    const answer = (name: string) => questions.find((q) => q.name === name)!.type(undefined, {})
    answer('type') // takes the type from the flag
    return answer('wf') !== null
  }
  expect(await asked('http')).toBe(true)
  expect(await asked('http', { wf: true })).toBe(false)
  for (const type of ['cli', 'ws', 'ssr'] as const) {
    expect(await asked(type)).toBe(false)
  }
})
