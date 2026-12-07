import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The dist imports the outlet primitives from `@wooksjs/event-wf` (externalized) instead of
// inlining their class bodies, which would drift from the dependency the next time it updates.
// It references no `@prostojs/wf`: that is not a dependency, so the one range
// `@wooksjs/event-wf` declares keeps one runtime copy (`instanceof StepRetriableError` holds).
//
// Skipped when the dist hasn't been built (so `pnpm test` standalone stays
// clean). Runs as a real assertion in the release pipeline, which builds
// before testing.
const distPath = resolve(__dirname, '../dist/index.mjs')
const distAvailable = existsSync(distPath)

describe.runIf(distAvailable)('event-wf dist externalization', () => {
  const dist = distAvailable ? readFileSync(distPath, 'utf8') : ''

  it.each(['HandleStateStrategy', 'EncapsulatedStateStrategy', 'WfStateStoreMemory'])(
    'does not inline class %s re-exported from @wooksjs/event-wf',
    (name) => {
      expect(dist).not.toMatch(new RegExp(`var ${name} = class`))
    },
  )

  it('imports the outlet primitives from @wooksjs/event-wf, nothing from @prostojs/wf', () => {
    expect(dist).toMatch(/from ["']@wooksjs\/event-wf["']/)
    expect(dist).not.toMatch(/@prostojs\/wf/)
    expect(readFileSync(resolve(__dirname, '../dist/index.d.ts'), 'utf8')).not.toMatch(
      /@prostojs\/wf/,
    )
  })
})
