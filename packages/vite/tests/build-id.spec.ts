import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { createBuilder, createServer } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'

import { computeBuildId } from '../src/build-id'
import { moostVite } from '../src/moost-vite'
import type { TMoostViteDevOptions } from '../src/moost-vite'
import { BUILD_ID_FILE } from '../src/prod-static'
import {
  DEFAULT_SSR_HEAD,
  DEFAULT_SSR_OUTLET,
  DEFAULT_SSR_STATE,
  sendSSRResponse,
} from '../src/utils'

const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('computeBuildId', () => {
  const files = [
    { fileName: 'index.html', content: '<html></html>' },
    { fileName: 'assets/app-1.js', content: 'export {}' },
    { fileName: 'assets/logo-1.png', content: new Uint8Array([1, 2, 3]) },
  ]

  it('is a 12-hex-digit hash that does not depend on the file order (deterministic builds)', () => {
    const id = computeBuildId(files)
    expect(id).toMatch(/^[\da-f]{12}$/)
    expect(computeBuildId(files.toReversed())).toBe(id)
  })

  it('changes when any file changes, is added, removed or renamed (every deploy is noticed)', () => {
    const id = computeBuildId(files)
    const variants = [
      files.map((f, i) => (i === 1 ? { ...f, content: 'export const x = 1' } : f)),
      files.map((f, i) => (i === 2 ? { ...f, content: new Uint8Array([1, 2, 4]) } : f)),
      [...files, { fileName: 'assets/lazy-1.js', content: '' }],
      files.slice(1),
      files.map((f, i) => (i === 1 ? { ...f, fileName: 'assets/app-2.js' } : f)),
    ]
    const ids = variants.map((variant) => computeBuildId(variant))
    expect(new Set([id, ...ids]).size).toBe(ids.length + 1)
  })
})

// ─── Real builds of a small fullstack app (client + server environments) ───

const HTML = `<!doctype html>
<html>
  <head><title>App</title>${DEFAULT_SSR_HEAD}</head>
  <body><div id="app">${DEFAULT_SSR_OUTLET}</div>${DEFAULT_SSR_STATE}<script type="module" src="/src/client.ts"></script></body>
</html>
`

/** A fullstack app: a client entry with a lazy chunk, a Moost entry stub and an SSR entry. */
function makeApp(): string {
  const root = mkdtempSync(join(tmpdir(), 'moost-build-id-'))
  dirs.push(root)
  const files: Record<string, string> = {
    'index.html': HTML,
    'src/client.ts': `void import('./lazy').then((m) => console.log(m.page))\n`,
    'src/lazy.ts': `export const page = 'LAZY_V1'\n`,
    'src/main.ts': `export const api = 1\n`,
    'src/entry-server.ts': `export function render(url: string) { return { html: url } }\n`,
    // a stub: the generated server entry imports @moostjs/vite/server, unresolvable here
    'server.ts': `export {}\n`,
    'public/robots.txt': 'User-agent: *\n',
  }
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), content)
  }
  return root
}

/** Runs `vite build` (all environments) and returns what the client output carries. */
async function build(
  root: string,
  options: Partial<TMoostViteDevOptions> = {},
  base?: string,
): Promise<{ id: string; html: string; meta: { content?: string; url?: string } }> {
  const builder = await createBuilder({
    root,
    base,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      moostVite({
        entry: './src/main.ts',
        middleware: true,
        serverEntry: './server.ts',
        precompress: false,
        ...options,
      }),
    ],
  })
  await builder.buildApp()
  const client = join(root, 'dist/client')
  const { id } = JSON.parse(readFileSync(join(client, BUILD_ID_FILE), 'utf8')) as { id: string }
  const html = readFileSync(join(client, 'index.html'), 'utf8')
  const tag = /<meta name="moost-build"[^>]*>/.exec(html)?.[0] ?? ''
  return {
    id,
    html,
    meta: {
      content: /content="([^"]*)"/.exec(tag)?.[1],
      url: /data-url="([^"]*)"/.exec(tag)?.[1],
    },
  }
}

describe('build id — vite build (middleware mode)', () => {
  it('SPA: writes moost-build.json and the matching meta into index.html', async () => {
    const root = makeApp()
    const { id, html, meta } = await build(root)
    expect(id).toMatch(/^[\da-f]{12}$/)
    expect(meta).toEqual({ content: id, url: '/moost-build.json' })
    // the meta sits in <head>, no placeholder left anywhere
    expect(html.indexOf('name="moost-build"')).toBeLessThan(html.indexOf('</head>'))
    expect(html).not.toContain('__MOOST_BUILD_')
    // the server build gets no build-id file
    expect(existsSync(join(root, 'dist/server', BUILD_ID_FILE))).toBe(false)
  })

  it('same sources → same id; a changed lazy module → new id (an unchanged redeploy does not reload open pages)', async () => {
    const root = makeApp()
    const first = await build(root)
    const again = await build(root)
    expect(again.id).toBe(first.id)
    writeFileSync(join(root, 'src/lazy.ts'), `export const page = 'LAZY_V2'\n`)
    const changed = await build(root)
    expect(changed.id).not.toBe(first.id)
    expect(changed.meta.content).toBe(changed.id)
  })

  it('points the meta at the file under Vite `base` (the file itself stays at the client root)', async () => {
    const root = makeApp()
    const { id, meta } = await build(root, {}, '/app/')
    expect(meta).toEqual({ content: id, url: '/app/moost-build.json' })
  })

  it('keeps the check same-origin when `base` is an absolute URL (a CDN may lack the file, CORS)', async () => {
    for (const base of ['https://cdn.example.com/app/', '//cdn.example.com/app/']) {
      const root = makeApp()
      const { id, html, meta } = await build(root, {}, base)
      expect(html).toContain(`src="${base}assets/`) // assets do come from the CDN
      expect(meta).toEqual({ content: id, url: '/moost-build.json' })
    }
  })

  it('SSR: the client template carries the meta, and rendered pages keep it', async () => {
    const root = makeApp()
    const { id, html, meta } = await build(root, { ssrEntry: './src/entry-server.ts' })
    expect(meta).toEqual({ content: id, url: '/moost-build.json' })
    expect(existsSync(join(root, 'dist/server', BUILD_ID_FILE))).toBe(false)

    // the production server renders pages from this template
    let page = ''
    const res = {
      statusCode: 0,
      setHeader: () => {},
      end: (body: string) => void (page = body),
    }
    sendSSRResponse(
      res as never,
      html,
      { ssrOutlet: DEFAULT_SSR_OUTLET, ssrState: DEFAULT_SSR_STATE, ssrHead: DEFAULT_SSR_HEAD },
      { html: '<p>PAGE</p>', head: '<title>Page</title>', state: '{}' },
    )
    expect(page).toContain('<p>PAGE</p>')
    expect(page).toContain(`<meta name="moost-build" content="${id}" data-url="/moost-build.json">`)
  })
})

describe('build id — vite serve', () => {
  it('injects no meta in dev (the browser helper then does nothing)', async () => {
    const root = makeApp()
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true, hmr: false, ws: false },
      plugins: [moostVite({ entry: './src/main.ts', middleware: true })],
    })
    try {
      const html = await server.transformIndexHtml('/', HTML)
      expect(html).toContain('/src/client.ts')
      expect(html).not.toContain('moost-build')
    } finally {
      await server.close()
    }
  })
})

describe('build id — backend mode', () => {
  it('stamps nothing: Moost answers every request, there is no client build', () => {
    const plugins = (moostVite({ entry: './src/main.ts' }) as (Plugin | null)[]).filter(
      (plugin): plugin is Plugin => plugin !== null,
    )
    expect(plugins.map((plugin) => plugin.name)).not.toContain('moost-vite:build-id')
  })
})
