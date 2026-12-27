import type { Plugin } from 'vite'
import { describe, expect, it, vi } from 'vitest'

import { moostVite } from '../src/moost-vite'

// the package.json of the app, which the plugin reads from the working directory
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const pkg = JSON.stringify({ dependencies: { '@acme/models': '1.0.0', moost: '1.0.0' } })
  const readFileSync = (file: string, ...rest: []) =>
    file === 'package.json' ? pkg : fs.readFileSync(file, ...rest)
  return { ...fs, readFileSync }
})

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

describe('backend mode — what stays out of the bundle', () => {
  const external = (ssr?: Record<string, unknown>) => {
    const { external: list } = backendBuild({ ssr }).rollupOptions as { external: RegExp[] }
    return (id: string) => list.some((re) => re.test(id))
  }
  const [first, second] = ['@acme/models', 'moost']
  const deps = [first, second]

  it('is every dependency and what Node has', () => {
    const isExternal = external()
    expect([...deps, `${first}/sub`, 'node:fs', 'fs'].every((id) => isExternal(id))).toBe(true)
  })

  it.each([
    ['a name', (name: string) => name],
    ['a pattern', (name: string) => [new RegExp(`^${name}$`)]],
  ])('bundles a package named in `ssr.noExternal` (%s)', (_, noExternal) => {
    const isExternal = external({ noExternal: noExternal(first) })
    expect(isExternal(first)).toBe(false)
    expect(isExternal(`${first}/model.as`)).toBe(false)
    expect(isExternal(second)).toBe(true)
  })

  it('bundles every package with `ssr.noExternal: true`, but not what Node has', () => {
    const isExternal = external({ noExternal: true })
    expect(deps.some((id) => isExternal(id))).toBe(false)
    expect(isExternal('node:fs')).toBe(true)
  })
})

describe('the transform of the source', () => {
  async function transformed(command: 'build' | 'serve'): Promise<string | undefined> {
    const [plugin] = moostVite({ entry: './src/main.ts' }) as Plugin[]
    await (plugin.configResolved as Function)({ command, plugins: [] })
    const result = await (plugin.transform as Function)(`@Injectable()\nclass A {}\n`, 'a.ts')
    return result?.code
  }

  it('marks the classes for the dev server only: a build keeps the source', async () => {
    expect(await transformed('serve')).toContain('@__VITE_ID(import.meta.filename)')
    expect(await transformed('build')).toBeUndefined()
  })
})
