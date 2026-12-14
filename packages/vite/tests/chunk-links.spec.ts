import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'

import { moostVite } from '../src/moost-vite'
import type { TChunkLinksMap } from '../src/utils'
import { CHUNK_LINKS_FILE, createChunkLinks } from '../src/utils'

const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

/** Large enough (> 4 KB) not to be inlined: emitted as asset files. */
const big = (rule: string) => `${rule}\n`.repeat(300)

/**
 * A fullstack app: the client entry has its own CSS and `?url` imports (a theme stylesheet,
 * a worker), and loads two lazy routes; both import a shared module with its own CSS, and
 * one has a `?url` import of its own.
 */
function makeApp(): string {
  const root = mkdtempSync(join(tmpdir(), 'moost-chunk-links-'))
  dirs.push(root)
  const files: Record<string, string> = {
    'index.html': `<!doctype html><html><head><!--ssr-head--></head><body><div id="app"><!--ssr-outlet--></div><script type="module" src="/src/client.ts"></script></body></html>`,
    'src/client.ts': [
      `import './main.css'`,
      `import dark from './dark.css?url'`,
      `import worker from './worker.mjs?url'`,
      `console.log(dark, worker)`,
      `void import('./a')`,
      `void import('./b')`,
    ].join('\n'),
    'src/main.css': `.main { color: blue }\n`,
    'src/dark.css': big('.dark { color: black }'),
    'src/worker.mjs': big('self.postMessage(1)'),
    'src/a.ts': `import './a.css'\nimport { shared } from './shared'\nimport icon from './icon.css?url'\nexport const a = shared + icon\n`,
    'src/a.css': `.a { color: red }\n`,
    'src/icon.css': big('.icon { color: gray }'),
    'src/b.ts': `import './b.css'\nimport { shared } from './shared'\nexport const b = shared\n`,
    'src/b.css': `.b { color: green }\n`,
    'src/shared.ts': `import './shared.css'\nexport const shared = 'shared'\n`,
    'src/shared.css': `.shared { color: pink }\n`,
    'src/main.ts': `export const api = 1\n`,
    'src/entry-server.ts': `export function render(url: string) { return { html: url } }\n`,
    // a stub: the generated server entry imports @moostjs/vite/server, unresolvable here
    'server.ts': `export {}\n`,
  }
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), content)
  }
  return root
}

/** `vite build` with SSR; returns the client template, the chunk-links map and the entry chunk. */
async function build(base: string, minify: boolean) {
  const root = makeApp()
  const builder = await createBuilder({
    root,
    base,
    configFile: false,
    logLevel: 'silent',
    build: { minify },
    plugins: [
      moostVite({
        entry: './src/main.ts',
        middleware: true,
        serverEntry: './server.ts',
        ssrEntry: './src/entry-server.ts',
        precompress: false,
      }),
    ],
  })
  await builder.buildApp()
  const client = join(root, 'dist/client')
  const template = readFileSync(join(client, 'index.html'), 'utf8')
  const map = JSON.parse(readFileSync(join(client, CHUNK_LINKS_FILE), 'utf8')) as TChunkLinksMap
  const entry = readdirSync(join(client, 'assets'))
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(join(client, 'assets', file), 'utf8'))
    .find((code) => code.includes('__vite__mapDeps'))
  return { template, map, entry: entry ?? '' }
}

/** The URLs Vite's preload helper loads for `import('./<name>')` in the built entry chunk. */
function preloadDeps(entry: string, name: string): string[] {
  const all = JSON.parse(/m\.f=(\[[^\]]*\])/.exec(entry)?.[1] ?? '[]') as string[]
  const call = new RegExp(
    `import\\(\\s*[\`"']\\./${name}-[\\w-]+\\.js[\`"']\\s*\\),\\s*__vite__mapDeps\\(\\[([\\d,]+)\\]\\)`,
  ).exec(entry)
  return (call?.[1] ?? '').split(',').map((index) => all[Number(index)])
}

describe('chunk links — vite build', () => {
  for (const [base, minify] of [
    ['/', true],
    ['https://cdn.example.com/app/', false],
  ] as const) {
    it(`maps each lazy module to the URLs Vite's preload helper loads (base ${base}, minify ${minify})`, async () => {
      const { template, map, entry } = await build(base, minify)
      if (!minify) {
        // the helper's URL of a dep: `assetsURL(dep)` = base + dep
        expect(entry).toContain(`return ${JSON.stringify(base)} + dep;`)
      }
      // the chunk, the shared chunk it imports with its CSS, then its own CSS
      const depsA = preloadDeps(entry, 'a')
      expect(depsA).toEqual([
        expect.stringMatching(/^assets\/a-[\w-]+\.js$/),
        expect.stringMatching(/^assets\/shared-[\w-]+\.js$/),
        expect.stringMatching(/^assets\/shared-[\w-]+\.css$/),
        expect.stringMatching(/^assets\/a-[\w-]+\.css$/),
      ])
      const hrefs = (id: string) => map.links[map.modules[id]]
      expect(hrefs('src/a.ts')).toEqual(depsA.map((dep) => `${base}${dep}`))
      expect(hrefs('src/b.ts')).toEqual(preloadDeps(entry, 'b').map((dep) => `${base}${dep}`))
      expect(hrefs('src/shared.ts')).toEqual(depsA.slice(1, 3).map((dep) => `${base}${dep}`))
      // one list per lazy chunk (a, b, shared), shared by the modules of the chunk
      expect(map.links).toHaveLength(3)
      expect(map.modules['src/a.css']).toBe(map.modules['src/a.ts'])
      expect(map.modules['src/shared.css']).toBe(map.modules['src/shared.ts'])
      // entry modules (the template links their chunk) and `?url` assets are never in it
      expect(map.modules['src/client.ts']).toBeUndefined()
      expect(JSON.stringify(map)).not.toMatch(/dark-|worker-|icon-/)

      // a render with the lazy route `a`: its chunks and all their CSS; entry modules add nothing
      const links = createChunkLinks(map, template)
      expect(links(['src/client.ts', 'src/main.css', 'src/a.ts', 'src/a.css'], '')).toBe(
        `<link rel="modulepreload" crossorigin href="${base}${depsA[0]}">` +
          `<link rel="modulepreload" crossorigin href="${base}${depsA[1]}">` +
          `<link rel="stylesheet" crossorigin href="${base}${depsA[2]}">` +
          `<link rel="stylesheet" crossorigin href="${base}${depsA[3]}">`,
      )
      expect(links(['src/client.ts', 'src/main.css'], '')).toBe('')
    })
  }
})
