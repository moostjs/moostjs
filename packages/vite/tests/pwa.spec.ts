import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'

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
  base?: string,
) {
  const builder = await createBuilder({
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
    const { html, read } = await build(makeApp(), { themeColor: '#123456' }, {}, '/app/')
    expect(html).toContain('<link rel="manifest" href="/app/manifest.webmanifest">')
    expect(html).toContain('<script type="module" src="/app/moost-pwa.js" data-moost-pwa>')
    expect(html).toContain('<link rel="apple-touch-icon" href="/app/icons/192.png">')
    expect(html).toContain('<meta name="theme-color" content="#123456">')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="My Shop">')
    expect(read('moost-pwa.js')).toContain('{"scope":"/app/","worker":"/app/sw.js"}')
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
    const { config, read } = await build(makeApp(), {}, {}, '/büro 1/')
    const { scope, assets, keep } = config()
    expect({ scope, assets }).toEqual({ scope: '/büro 1/', assets: '/büro 1/assets/' })
    expect(keep.every((path: string) => path.startsWith(scope))).toBe(true)
    expect(read('moost-pwa.js')).toContain('"worker":"/b%C3%BCro%201/sw.js"')
    const removed = await build(makeApp(), { remove: true }, {}, '/büro 1/')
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

  it('remove: a worker that removes the app, and no tags', async () => {
    const root = makeApp({ 'public/manifest.webmanifest': '{}' })
    const options = { pwa: { remove: true as const }, prefix: undefined }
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
    await expect(build(makeApp(), {}, {}, './')).rejects.toThrow(/`base` that starts with "\/"/)
    await expect(build(makeApp(), {}, {}, 'https://cdn.test/')).rejects.toThrow(/`base`/)
  })
})

it('dev: no tags, and a worker of an earlier build is removed', async () => {
  const server = await createServer({
    root: makeApp(),
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false },
    plugins: [moostVite({ entry: './src/main.ts', middleware: true, prefix: '/api', pwa: PWA })],
  })
  const http = createHttpServer(server.middlewares)
  try {
    expect(await server.transformIndexHtml('/', page())).not.toMatch(/moost-pwa|webmanifest/)
    http.listen(0, '127.0.0.1')
    await once(http, 'listening')
    const { port } = http.address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}/sw.js`)
    expect(response.headers.get('content-type')).toBe('text/javascript')
    expect(await response.text()).toContain('unregister()')
  } finally {
    http.close()
    await server.close()
  }
})
