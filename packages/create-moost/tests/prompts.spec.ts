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

it('asks for an installable app only without SSR; --pwa answers both questions', async () => {
  const ask = async (flags: object, values: object) => {
    const result = await getPrompts({ name: 'an-app', ...flags })
    const questions = vi.mocked(prompts).mock.lastCall![0] as {
      name: string
      type: (prev: unknown, values: object) => unknown
    }[]
    const asked = ['type', 'ssr', 'pwa'].filter(
      (name) => questions.find((q) => q.name === name)!.type(undefined, values) !== null,
    )
    return { asked, result }
  }
  const spa = await ask({}, { type: 'ssr', ssr: false })
  expect(spa.asked).toEqual(['type', 'ssr', 'pwa'])
  const ssr = await ask({}, { type: 'ssr', ssr: true })
  expect(ssr.asked).toEqual(['type', 'ssr'])
  const http = await ask({}, { type: 'http' })
  expect(http.asked).toEqual(['type'])
  const { asked, result } = await ask({ pwa: true }, {})
  expect(asked).toEqual([])
  expect(result).toMatchObject({ type: 'ssr', ssr: false, pwa: true })
})
