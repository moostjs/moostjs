import type { Plugin } from 'vite'
import { describe, expect, it } from 'vitest'

import { moostVite } from '../src/moost-vite'

/** The `build` config the backend-mode `vite build` resolves. */
function backendBuild(userConfig: Record<string, unknown> = {}): Record<string, unknown> {
  const [plugin] = moostVite({ entry: './src/main.ts' }) as Plugin[]
  const config = (plugin.config as Function)(userConfig, { command: 'build', mode: 'production' })
  return config.build
}

describe('backend mode — build target', () => {
  it('targets node20 whichever Node runs the build (Vite 8 rejects a bare "node")', () => {
    expect(backendBuild().target).toBe('node20')
  })

  it('keeps an explicit build.target', () => {
    expect(backendBuild({ build: { target: 'node26' } }).target).toBe('node26')
    expect(backendBuild({ build: { target: false } }).target).toBe(false)
  })
})
