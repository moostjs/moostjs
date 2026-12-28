import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBuilder, createServer } from 'vite'
import type { InlineConfig } from 'vite'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { moostVite } from '../src/moost-vite'
import type { TMoostViteDevOptions } from '../src/moost-vite'
import type { TPwaOptions } from '../src/pwa'

/** Real builds of a small app with a client and a server. */

const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

/** The first bytes of a PNG: all that the build reads of an icon. */
function png(width: number, height = width) {
  const head = Buffer.alloc(24)
  head.write('\u0089PNG', 'latin1')
  head.writeUInt32BE(width, 16)
  head.writeUInt32BE(height, 20)
  return head
}

const page = (head = '') =>
  `<!doctype html><html><head><title>Shop</title>${head}</head><body><script type="module" src="/src/client.ts"></script></body></html>`

function makeApp(files: Record<string, string | Buffer> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'moost-pwa-'))
  dirs.push(root)
  const all = {
    'index.html': page(),
    'src/client.ts': `void import('./lazy').then((m) => console.log(m.page))\n`,
    'src/lazy.ts': `export const page = 'LAZY_V1'\n`,
    'src/main.ts': `export const api = 1\n`,
    'server.ts': `export {}\n`,
    'public/icons/192.png': png(192),
    'public/icons/512.png': png(512),
    ...files,
  }
  for (const [rel, content] of Object.entries(all)) {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), content)
  }
  return root
}

const PWA: TPwaOptions = { name: 'My Shop', icons: ['icons/192.png', '/icons/512.png'] }

async function build(
  root: string,
  pwa: Partial<TPwaOptions> = {},
  options: Partial<TMoostViteDevOptions> = {},
  { base, ...others }: InlineConfig = {},
) {
  const builder = await createBuilder({
    ...others,
    root,
    base,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      moostVite({
        entry: './src/main.ts',
        middleware: true,
        prefix: '/api',
        serverEntry: './server.ts',
        precompress: false,
        pwa: { ...PWA, ...pwa },
        ...options,
      }),
    ],
  })
  await builder.buildApp()
  const read = (file: string) => readFileSync(join(root, 'dist/client', file), 'utf8')
  const has = (file: string) => existsSync(join(root, 'dist/client', file))
  const config = () => JSON.parse(/const CONFIG = (.*)/.exec(read('sw.js'))![1])
  return { read, has, config, html: read('index.html') }
}

describe('the build', () => {
  it('writes the manifest, with the sizes of the icons', async () => {
    const root = makeApp({ 'public/icons/round.png': png(512), 'public/icons/any.svg': '<svg/>' })
    const { read } = await build(root, {
      shortName: 'Shop',
      themeColor: '#1f6feb',
      icons: [...PWA.icons, { src: 'icons/round.png', maskable: true }, 'icons/any.svg'],
      manifest: { lang: 'de', display: 'minimal-ui' },
    })
    expect(JSON.parse(read('manifest.webmanifest'))).toEqual({
      name: 'My Shop',
      short_name: 'Shop',
      start_url: './',
      scope: './',
      display: 'minimal-ui',
      theme_color: '#1f6feb',
      lang: 'de',
      icons: [
        { src: 'icons/192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/round.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: 'icons/any.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
    })
  })

  it('adds the tags to the page, and starts the worker, below the base', async () => {
    const { html, read } = await build(makeApp(), { themeColor: '#123456' }, {}, { base: '/app/' })
    expect(html).toContain('<link rel="manifest" href="/app/manifest.webmanifest">')
    expect(html).toContain('<script type="module" src="/app/moost-pwa.js" data-moost-pwa>')
    expect(html).toContain('<link rel="apple-touch-icon" href="/app/icons/192.png">')
    expect(html).toContain('<meta name="theme-color" content="#123456">')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="My Shop">')
    expect(read('moost-pwa.js')).toContain('{"scope":"/app/","worker":"/app/sw.js"}')
    const manual = await build(makeApp(), { start: 'manual' })
    expect(manual.read('moost-pwa.js')).toContain('"manual":true')
  })

  it('leaves the tags that the page has of its own', async () => {
    const own =
      '<meta name="theme-color" content="red"><link rel="apple-touch-icon" href="/own.png">'
    const { html } = await build(makeApp({ 'index.html': page(own) }), { themeColor: 'blue' })
    expect(html.match(/theme-color/g)).toHaveLength(1)
    expect(html.match(/apple-touch-icon/g)).toHaveLength(1)
  })

  it('lists the files for the device, and leaves large ones to the server', async () => {
    const root = makeApp({
      'public/film.mp4': Buffer.alloc(3 * 1024 * 1024),
      'public/a b@2x.txt': 'x',
      'public/a#b.txt': 'x',
      'public/files/report.tar.gz': 'x',
      'public/.well-known/x.json': '{}',
      'public/api/me.json': '{}',
      'public/tool.js': Buffer.alloc(3 * 1024 * 1024, ' '),
    })
    const { config, html } = await build(
      root,
      { online: ['invoices', '/login/callback'] },
      { prefix: ['/api', '/auth'], precompress: true, sourcemap: true },
    )
    const { keep, extra, others, online, scope, assets, page: id } = config()
    expect(html).toContain(`content="${id}"`)
    expect(id).toMatch(/^[\da-f]{12}$/)
    expect({ scope, assets }).toEqual({ scope: '/', assets: '/assets/' })
    expect(keep).toEqual([
      '/',
      expect.stringMatching(/^\/assets\/index-.*\.js$/),
      expect.stringMatching(/^\/assets\/lazy-.*\.js$/),
      '/moost-pwa.js',
      '/tool.js',
    ])
    expect(extra).toEqual([
      '/a b@2x.txt',
      '/icons/192.png',
      '/icons/512.png',
      '/manifest.webmanifest',
    ])
    expect(others.filter((path: string) => !path.endsWith('.map'))).toEqual([
      '/a#b.txt',
      '/files/report.tar.gz',
      '/film.mp4',
      '/moost-build.json',
    ])
    expect(online).toEqual(['/api', '/auth', '/.well-known', '/invoices', '/login/callback'])
  })

  it('takes a base with other letters as the browser and the folder do', async () => {
    const { config, read } = await build(makeApp(), {}, {}, { base: '/büro 1/' })
    const { scope, assets, keep } = config()
    expect({ scope, assets }).toEqual({ scope: '/büro 1/', assets: '/büro 1/assets/' })
    expect(keep.every((path: string) => path.startsWith(scope))).toBe(true)
    expect(read('moost-pwa.js')).toContain('"worker":"/b%C3%BCro%201/sw.js"')
    const removed = await build(makeApp(), { remove: true }, {}, { base: '/büro 1/' })
    expect(removed.config()).toEqual({ scope: '/büro 1/' })
  })

  it('compresses the worker with the other files', async () => {
    const { has } = await build(makeApp(), {}, { precompress: true })
    expect(has('sw.js.br')).toBe(true)
  })

  it('a new build id for each change, also of a public file, and only then', async () => {
    const root = makeApp({ 'public/robots.txt': 'a' })
    const id = async () => {
      const { config } = await build(root)
      return config().buildId
    }
    const first = await id()
    expect(first).toMatch(/^[\da-f]{12}$/)
    expect(await id()).toBe(first)
    writeFileSync(join(root, 'public/robots.txt'), 'b')
    const second = await id()
    expect(second).not.toBe(first)
    writeFileSync(join(root, 'index.html'), page('<meta name="x">'))
    expect(await id()).not.toBe(second)
  })

  it('worker: the part of the app is in the worker, as one script', async () => {
    const root = makeApp({
      'src/shared.ts': `export const title: string = 'TITLE_V1'\n`,
      'src/notifications.ts': `import { title } from './shared'
declare const self: any
self.addEventListener('push', (event: any) => {
  event.waitUntil(self.registration.showNotification(title, { data: import.meta.env.BASE_URL }))
})
`,
    })
    const files = (config: { keep: string[]; extra: string[] }) => [...config.keep, ...config.extra]
    const plain = await build(root)
    const without = files(plain.config())
    expect(plain.read('sw.js')).not.toContain('push')

    const { read, config } = await build(
      root,
      { worker: '/src/notifications.ts' },
      {},
      { base: '/app/' },
    )
    const script = read('sw.js')
    expect(script).toMatch(/addEventListener\(['"`]push/)
    expect(script).toMatch(/TITLE_V1/)
    expect(script).toMatch(/['"`]\/app\/['"`]/)
    expect(script).not.toMatch(/^\s*(?:import|export) /m)
    // It is no file of its own.
    expect(files(config())).toHaveLength(without.length)

    const before = config().buildId
    writeFileSync(join(root, 'src/shared.ts'), `export const title = 'TITLE_V2'\n`)
    const next = await build(root, { worker: 'src/notifications.ts' }, {}, { base: '/app/' })
    expect(next.read('sw.js')).toContain('TITLE_V2')
    expect(next.config().buildId).not.toBe(before)
    const again = await build(root, { worker: 'src/notifications.ts' }, {}, { base: '/app/' })
    expect(again.config().buildId).toBe(next.config().buildId)
  })

  it('worker: is built with the settings of the app', async () => {
    const root = makeApp({
      '.env.staging': 'VITE_TITLE=FROM_ENV\n',
      'src/shared.ts': `export const shared = 'FROM_ALIAS'\n`,
      'node_modules/lib/package.json': JSON.stringify({ name: 'lib', main: 'index.js' }),
      'node_modules/lib/index.js': `module.exports = process.env.NODE_ENV === 'production' ? 'LIB_PROD' : 'LIB_DEV'\n`,
      'src/notifications.ts': `import { shared } from '@/shared'
import lib from 'lib'
declare const __VERSION__: string
self.addEventListener('push', () => console.log(shared, lib, __VERSION__, import.meta.env.VITE_TITLE))
`,
    })
    vi.stubEnv('NODE_ENV', 'production') // as `vite build` has it
    const { read } = await build(
      root,
      { worker: 'src/notifications.ts' },
      {},
      {
        mode: 'staging',
        define: { __VERSION__: '"FROM_DEFINE"' },
        resolve: { alias: { '@': join(root, 'src') } },
      },
    ).finally(() => vi.unstubAllEnvs())
    const script = read('sw.js')
    for (const text of ['FROM_ALIAS', 'FROM_ENV', 'FROM_DEFINE', 'LIB_PROD']) {
      expect(script).toContain(text)
    }
    expect(script).not.toContain('process.env')
  })

  it('remove: a worker that removes the app, and no tags', async () => {
    const root = makeApp({ 'public/manifest.webmanifest': '{}' })
    const options = { pwa: { remove: true as const, worker: 'src/gone.ts' }, prefix: undefined }
    const { html, has, read } = await build(root, {}, options)
    expect(html).not.toMatch(/manifest|moost-pwa/)
    expect(has('moost-pwa.js')).toBe(false)
    expect(read('sw.js')).toContain('unregister()')
  })

  it('without the option nothing is written', async () => {
    const { html, has } = await build(makeApp(), {}, { pwa: undefined })
    expect(html).not.toMatch(/manifest|moost-pwa/)
    expect(['sw.js', 'moost-pwa.js', 'manifest.webmanifest'].some((file) => has(file))).toBe(false)
  })
})

describe('mistakes stop the build with a sentence', () => {
  it('an app that has got server rendering can still take it off the devices', () => {
    const ssr = { entry: './src/main.ts', middleware: true, ssrEntry: './src/ssr.ts' }
    expect(() => moostVite({ ...ssr, pwa: { remove: true } })).not.toThrow()
  })

  const base = { entry: './src/main.ts', middleware: true, prefix: '/api', pwa: PWA }
  it.each<[string, Partial<TMoostViteDevOptions>, RegExp]>([
    ['no frontend', { middleware: false }, /`middleware: true`/],
    ['no prefix', { prefix: undefined }, /`prefix`, such as '\/api'/],
    ['server rendering', { ssrEntry: './src/ssr.ts' }, /without `ssrEntry` only/],
    ['everything is for the server', { prefix: '/' }, /cannot be "\/"/],
    ['no name', { pwa: { ...PWA, name: '' } }, /`name` of the app/],
  ])('%s', (_, options, message) => {
    expect(() => moostVite({ ...base, ...options })).toThrow(message)
  })

  it.each<[string, Partial<TPwaOptions>, RegExp]>([
    ['an icon that is not there', { icons: ['icons/no.png'] }, /"icons\/no\.png" is not in the/],
    ['a size is missing', { icons: ['icons/192.png'] }, /a PNG of 512 x 512 pixels/],
    [
      'only a round one',
      { icons: ['icons/192.png', { src: 'icons/512.png', maskable: true }] },
      /512 x 512/,
    ],
    ['not square', { icons: ['icons/wide.png'] }, /must be square, it is 512x192/],
    ['another format', { icons: ['icons/photo.jpg'] }, /must be a PNG or an SVG/],
  ])('%s', async (_, pwa, message) => {
    const root = makeApp({
      'public/icons/wide.png': png(512, 192),
      'public/icons/photo.jpg': 'jpg',
    })
    await expect(build(root, pwa)).rejects.toThrow(message)
  })

  it('a file with the same name, and a base that no worker can have', async () => {
    const root = makeApp({ 'public/sw.js': '' })
    await expect(build(root)).rejects.toThrow(/writes "sw\.js": take it out/)
    await expect(build(makeApp(), { worker: 'src/gone.ts' })).rejects.toThrow(
      /file of `worker` is not there: .*gone\.ts/,
    )
    await expect(build(makeApp(), {}, {}, { base: './' })).rejects.toThrow(
      /`base` that starts with "\/"/,
    )
    await expect(build(makeApp(), {}, {}, { base: 'https://cdn.test/' })).rejects.toThrow(/`base`/)
  })
})

/** What the dev server answers for the page and for `/sw.js`. */
async function dev(root: string, pwa: Partial<TPwaOptions> = {}, base = '/') {
  const server = await createServer({
    root,
    base,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false },
    plugins: [
      moostVite({
        entry: './src/main.ts',
        middleware: true,
        prefix: '/api',
        pwa: { ...PWA, ...pwa },
      }),
    ],
  })
  const http = createHttpServer(server.middlewares)
  try {
    const html = await server.transformIndexHtml(base, page())
    http.listen(0, '127.0.0.1')
    await once(http, 'listening')
    const { port } = http.address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}${base}sw.js`)
    const { status, headers } = response
    return { html, status, type: headers.get('content-type'), script: await response.text() }
  } finally {
    http.close()
    await server.close()
  }
}

it('dev: no tags, and a worker of an earlier build is removed', async () => {
  const { html, script, type } = await dev(makeApp())
  expect(type).toBe('text/javascript')
  expect(html).not.toMatch(/moost-pwa|webmanifest|serviceWorker/)
  expect(script).toContain('unregister()')
})

it('dev: with `worker` the part of the app runs, and nothing is kept', async () => {
  const root = makeApp({ 'src/notifications.ts': `self.addEventListener('push', () => {})\n` })
  const { html, script, type } = await dev(root, { worker: 'src/notifications.ts' }, '/app/')
  expect(type).toBe('text/javascript')
  expect(html).toContain('register("/app/sw.js", { scope: "/app/", updateViaCache: \'none\' })')
  expect(html).not.toMatch(/moost-pwa|webmanifest/)
  expect(script).toMatch(/addEventListener\(['"`]push/)
  expect(script).not.toMatch(/unregister|respondWith/)

  writeFileSync(join(root, 'src/notifications.ts'), 'self.addEventListener(')
  // (500 of `vite`; with `middlewareMode` Vite logs the error and lets the request go on)
  const broken = await dev(root, { worker: 'src/notifications.ts' })
  expect(broken.status).toBeGreaterThanOrEqual(400)
})
