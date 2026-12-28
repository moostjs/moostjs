import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBuilder } from 'vite'
import type { InlineConfig } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'

import { moostVite } from '../src/moost-vite'

const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

/**
 * A page with a small start script that loads the app. The app shares a module with the start
 * script and one with another lazy part, and has styles of its own.
 */
const FILES: Record<string, string> = {
  'index.html': `<!doctype html><html><head><title>x</title></head><body><script type="module" src="/src/entry.ts"></script></body></html>`,
  'src/entry.ts': `import './entry.css'\nimport { both } from './both'\nconsole.log(both)\nvoid import('./start')\nvoid import('./help')\n`,
  'src/entry.css': `.entry { color: blue }\n`,
  'src/both.ts': `export const both = 'both'\n`,
  'src/start.ts': `import './start.css'\nimport { both } from './both'\nimport { shared } from './shared'\nconsole.log(both, shared)\nvoid import('./route')\n`,
  'src/start.css': `.start { color: red }\n`,
  'src/shared.ts': `import './shared.css'\nexport const shared = 'shared'\n`,
  'src/shared.css': `.shared { color: pink }\n`,
  'src/help.ts': `import { shared } from './shared'\nconsole.log('help', shared)\n`,
  'src/route.ts': `import { shared } from './shared'\nconsole.log('route', shared)\n`,
  'src/main.ts': `export const api = 1\n`,
  // a stub: the generated server entry imports @moostjs/vite/server, unresolvable here
  'server.ts': `export {}\n`,
}

/** The tags that `preload` adds to the built page, and the page. */
async function build(preload: string[] | undefined, config: InlineConfig = {}, ssrEntry?: string) {
  const root = mkdtempSync(join(tmpdir(), 'moost-preload-'))
  dirs.push(root)
  for (const [file, content] of Object.entries(FILES)) {
    mkdirSync(join(root, file, '..'), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  const plugin = moostVite({
    entry: './src/main.ts',
    middleware: true,
    serverEntry: './server.ts',
    precompress: false,
    preload,
    ssrEntry,
  })
  const builder = await createBuilder({
    ...config,
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [plugin],
  })
  await builder.buildApp()
  const html = readFileSync(join(root, 'dist/client/index.html'), 'utf8')
  const links = [...html.matchAll(/<link[^>]*>/g)].map(([tag]) => tag.replace(/-[\w-]{8}\./, '.'))
  return { html, links }
}

describe('preload', () => {
  it('links the chunk, what it imports and its styles, once', async () => {
    const without = await build(undefined)
    expect(without.links.join('')).not.toMatch(/start|shared/)

    const { links } = await build(['/src/start.ts'])
    expect(links.filter((tag) => !without.links.includes(tag))).toEqual([
      '<link rel="modulepreload" crossorigin href="/assets/start.js">',
      '<link rel="modulepreload" crossorigin href="/assets/shared.js">',
      // no stylesheet: import() adds it, in its order
      '<link rel="preload" as="style" crossorigin href="/assets/shared.css">',
      '<link rel="preload" as="style" crossorigin href="/assets/start.css">',
    ])
    expect(new Set(links).size).toBe(links.length)
    expect(links.join('')).not.toMatch(/route|help/)
  })

  it('takes several files, any form of the path, the base and the nonce', async () => {
    const { links } = await build(['./src/route.ts', 'src/start.ts'], {
      base: '/app/',
      html: { cspNonce: 'N' },
    })
    const added = links.filter((tag) => /start|shared|route/.test(tag))
    expect(added).toHaveLength(5)
    expect(added[0]).toContain('href="/app/assets/route.js"')
    expect(added.filter((tag) => tag.includes('modulepreload')).join('')).toContain('nonce="N"')
  })

  it('a file that the page loads at its start anyway adds nothing', async () => {
    const without = await build(undefined)
    const { links } = await build(['/src/entry.ts', '/src/both.ts'])
    expect(links).toEqual(without.links)
  })

  it('a file that no page loads stops the build', async () => {
    await expect(build(['/src/gone.ts'])).rejects.toThrow(
      /preload: no page of this build loads "\/src\/gone\.ts"/,
    )
  })

  it('refuses server rendering, which links the files of each page by itself', async () => {
    await expect(build(['/src/start.ts'], {}, './src/entry-server.ts')).rejects.toThrow(
      /preload: .*`ssrEntry`/,
    )
  })
})
