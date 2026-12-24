import type { MoostWf } from './event-wf'

/** Assigns the result of `resume()` over the one of `start()`: compiled by every build. */
export async function runToEnd(wf: MoostWf, id: string): Promise<boolean> {
  let result = await wf.start(id, {})
  while (!result.finished) {
    result = await wf.resume(result.state, { input: { name: 'Ann' } })
  }
  return result.finished
}
