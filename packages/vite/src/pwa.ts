import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { open, readFile, stat, writeFile } from 'node:fs/promises'
import { extname, join, relative, resolve, sep } from 'node:path'
import { build as viteBuild } from 'vite'
import type { HtmlTagDescriptor, Plugin, ResolvedConfig, Rollup } from 'vite'

import { collectFiles } from './precompress'
import { BUILD_ID_FILE } from './prod-static'
import { renderDevWorker, renderRegister, renderRemover, renderWorker } from './pwa-worker'
import { normalizePrefixes, PLUGIN_NAME } from './utils'

/** An icon of the app: a square PNG, or an SVG, in the `public` folder. */
export interface TPwaIcon {
  /** Path in the `public` folder: `'icons/512.png'`. */
  src: string
  /**
   * The picture fills the whole square, with nothing important near the edge, so that Android
   * may cut it to a circle.
   */
  maskable?: boolean
}

export interface TPwaOptions {
  /** The name of the app. */
  name: string
  /** The text below the icon, when `name` is too long for it. */
  shortName?: string
  /**
   * Icons in the `public` folder. A square PNG of 192 and one of 512 pixels are needed: without
   * them Chrome does not offer to install the app.
   */
  icons: (string | TPwaIcon)[]
  /** The colour of the title bar: `'#1f6feb'`. */
  themeColor?: string
  /** The colour of the first screen while the app starts. */
  backgroundColor?: string
  /**
   * More members of the web app manifest, for example `shortcuts`, `lang` or `display`. They win
   * over what the other options make.
   */
  manifest?: Record<string, unknown>
  /**
   * More paths that only the server can answer, next to `prefix`: a page or a file that is not
   * part of the client build, such as `['/invoices', '/login/callback']`. Files of the build
   * below such a path are not kept on the device.
   */
  online?: string[]
  /**
   * A file with your own part of the service worker, for notifications for example:
   * `'src/notifications.ts'`. The build makes one script of it and what it imports, and puts it
   * behind the part that keeps the app on the device. The plugins of your config do not run for
   * it. It listens to `push`, `notificationclick`
   * and the like, not to `install`, `activate` or `fetch`. In development the service worker has
   * this part alone.
   */
  worker?: string
  /**
   * `'manual'`: the files are loaded onto a device only after the page has called `startPwa()` of
   * `@moostjs/vite/client`, after a sign-in for example, and not at the first visit of everybody. A device
   * that has the app already goes on without it. Default: `'auto'`, at the first visit.
   */
  start?: 'auto' | 'manual'
  /** See {@link TPwaRemove}. */
  remove?: boolean
}

/**
 * Takes the app off the devices again: the pages load from the server as before. Keep it for as
 * long as somebody may come back with an old version. Leaving out `pwa` is not enough, because
 * a device keeps what it has. The other options have no effect then.
 */
export type TPwaRemove = Partial<TPwaOptions> & { remove: true }

const WORKER_FILE = 'sw.js'
const MANIFEST_FILE = 'manifest.webmanifest'
const REGISTER_FILE = 'moost-pwa.js'
/** The app does not run without these. */
const CODE_RE = /\.(?:m?js|css|wasm)$/
/** Another file that is larger is not worth the space on every device: the server answers it. */
const MAX_FILE_SIZE = 2 * 1024 * 1024

const fail = (message: string): never => {
  throw new Error(`[${PLUGIN_NAME}] pwa: ${message}`)
}

/** Starts the worker in development, where it has the app's own part alone. */
const devRegister = (base: string) =>
  `navigator.serviceWorker?.register(${JSON.stringify(base + WORKER_FILE)}, { scope: ${JSON.stringify(base)}, updateViaCache: 'none' })`

/** The options that `pwa` depends on. */
interface TPwaContext {
  middleware?: boolean
  prefix?: string[]
  ssrEntry?: string
}

function checkOptions(
  pwa: TPwaOptions | TPwaRemove,
  { middleware, prefix, ssrEntry }: TPwaContext,
): void {
  if (!middleware) {
    fail('needs `middleware: true`, a build with a frontend.')
  }
  if (pwa.remove) {
    return // an app that gives it up may have got server rendering
  }
  if (ssrEntry) {
    fail('works without `ssrEntry` only: with server rendering every page comes from the server.')
  }
  if (!prefix) {
    fail("needs `prefix`, such as '/api': requests below it always go to the server.")
  }
  if ([...prefix!, ...(normalizePrefixes(pwa.online) ?? [])].includes('')) {
    fail('`prefix` and `online` cannot be "/": then nothing is left for the device.')
  }
  if (!pwa.name) {
    fail('needs the `name` of the app.')
  }
}

interface TIcon extends TPwaIcon {
  type: string
  sizes: string
}

/** Width and height of a PNG, from its first bytes. */
async function pngSize(file: string): Promise<[number, number] | undefined> {
  const handle = await open(file)
  try {
    const head = Buffer.alloc(24)
    await handle.read(head, 0, 24, 0)
    return head.toString('latin1', 1, 4) === 'PNG'
      ? [head.readUInt32BE(16), head.readUInt32BE(20)]
      : undefined
  } finally {
    await handle.close()
  }
}

async function readIcon(icon: string | TPwaIcon, publicDir: string): Promise<TIcon> {
  const { src, maskable } = typeof icon === 'string' ? { src: icon, maskable: false } : icon
  const path = src.replace(/^\.?\//, '')
  const file = join(publicDir, path)
  if (!existsSync(file)) {
    fail(`the icon "${src}" is not in the folder ${publicDir}.`)
  }
  if (extname(path) === '.svg') {
    return { src: path, maskable, type: 'image/svg+xml', sizes: 'any' }
  }
  const [width, height] =
    (await pngSize(file)) ?? fail(`the icon "${src}" must be a PNG or an SVG.`)
  if (width !== height) {
    fail(`the icon "${src}" must be square, it is ${width}x${height}.`)
  }
  return { src: path, maskable, type: 'image/png', sizes: `${width}x${height}` }
}

async function readIcons(pwa: TPwaOptions, publicDir: string): Promise<TIcon[]> {
  const icons = await Promise.all((pwa.icons ?? []).map((icon) => readIcon(icon, publicDir)))
  for (const sizes of ['192x192', '512x512']) {
    if (!icons.some((icon) => icon.sizes === sizes && !icon.maskable)) {
      fail(`\`icons\` needs a PNG of ${sizes.replace('x', ' x ')} pixels.`)
    }
  }
  return icons
}

function manifestOf(pwa: TPwaOptions, icons: TIcon[]): string {
  // relative addresses: right below every `base` and behind every proxy
  const manifest = {
    name: pwa.name,
    short_name: pwa.shortName,
    start_url: './',
    scope: './',
    display: 'standalone',
    theme_color: pwa.themeColor,
    background_color: pwa.backgroundColor,
    icons: icons.map(({ src, sizes, type, maskable }) => ({
      src,
      sizes,
      type,
      purpose: maskable ? 'maskable' : undefined,
    })),
    ...pwa.manifest,
  }
  return JSON.stringify(manifest, null, 2)
}

/** The tags for the page. What the page has of its own stays. */
function tagsOf(pwa: TPwaOptions, icons: TIcon[], base: string, html: string): HtmlTagDescriptor[] {
  const tag = (name: string, attrs: HtmlTagDescriptor['attrs']): HtmlTagDescriptor => ({
    tag: name,
    attrs,
    injectTo: 'head',
  })
  const has = (value: string) => new RegExp(`(?:name|rel)=["']?${value}["'\\s>]`, 'i').test(html)
  const touchIcon = icons.find((icon) => icon.sizes === '192x192' && !icon.maskable)!
  const tags = [
    tag('link', { rel: 'manifest', href: base + MANIFEST_FILE }),
    tag('script', { type: 'module', src: base + REGISTER_FILE, 'data-moost-pwa': true }),
  ]
  if (pwa.themeColor && !has('theme-color')) {
    tags.push(tag('meta', { name: 'theme-color', content: pwa.themeColor }))
  }
  if (!has('apple-touch-icon')) {
    tags.push(tag('link', { rel: 'apple-touch-icon', href: base + touchIcon.src }))
  }
  if (!has('apple-mobile-web-app-title')) {
    const content = pwa.shortName ?? pwa.name
    tags.push(tag('meta', { name: 'apple-mobile-web-app-title', content }))
  }
  return tags
}

/** The app's own part of the worker, as one plain script. */
async function bundleWorker(config: ResolvedConfig, file: string): Promise<string> {
  const { root, base, mode, define, envDir, envPrefix, resolve: resolving, build } = config
  const result = await viteBuild({
    configFile: false,
    root,
    base,
    mode,
    // Vite leaves this one to the user of a library, and a worker has no `process`
    define: { 'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV), ...define },
    envDir,
    envPrefix,
    publicDir: false,
    logLevel: 'warn',
    resolve: { alias: resolving.alias, conditions: resolving.conditions },
    build: {
      write: false,
      target: build.target,
      minify: build.minify,
      lib: { entry: file, formats: ['iife'], name: 'worker', fileName: 'worker' },
    },
  })
  const [{ output }] = [result].flat() as Rollup.RollupOutput[]
  return output[0].code
}

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')

export interface TPwa {
  plugins: Plugin[]
  /** Writes the worker into the finished client build, before it is compressed. */
  writeWorker(config: ResolvedConfig): Promise<void>
}

/** The option `pwa`: an app that can be installed and opens without a network. */
export function createPwa(options: TPwaOptions | TPwaRemove, context: TPwaContext): TPwa {
  checkOptions(options, context)
  const pwa = options as TPwaOptions
  const online = [
    ...(context.prefix ?? []),
    '/.well-known',
    ...(normalizePrefixes(pwa.online) ?? []),
  ]
  let base = '/'
  let icons: TIcon[] = []
  /** The file of the option `worker`. */
  let own = ''

  function findOwn(root: string): void {
    if (pwa.worker && !pwa.remove) {
      own = join(root, pwa.worker)
      if (!existsSync(own)) {
        fail(`the file of \`worker\` is not there: ${own}.`)
      }
    }
  }

  const build: Plugin = {
    name: `${PLUGIN_NAME}:pwa`,
    apply: 'build',
    async configResolved(config) {
      ;({ base } = config)
      if (!base.startsWith('/') || base.startsWith('//')) {
        fail(`needs a \`base\` that starts with "/", such as "/app/". It is "${base}".`)
      }
      for (const file of pwa.remove ? [WORKER_FILE] : [WORKER_FILE, MANIFEST_FILE, REGISTER_FILE]) {
        if (existsSync(join(config.publicDir, file))) {
          fail(`the build writes "${file}": take it out of ${config.publicDir}.`)
        }
      }
      icons = pwa.remove ? [] : await readIcons(pwa, config.publicDir)
      findOwn(config.root)
    },
    transformIndexHtml(html) {
      return pwa.remove ? [] : tagsOf(pwa, icons, base, html)
    },
    generateBundle() {
      if (pwa.remove || this.environment.name !== 'client') {
        return
      }
      const emit = (fileName: string, source: string) =>
        this.emitFile({ type: 'asset', fileName, source })
      emit(MANIFEST_FILE, manifestOf(pwa, icons))
      const isManual = pwa.start === 'manual'
      emit(REGISTER_FILE, renderRegister(base, base + WORKER_FILE, isManual))
    },
  }

  // A browser that opened the built app on this port before still has its worker.
  const dev: Plugin = {
    name: `${PLUGIN_NAME}:pwa-dev`,
    apply: 'serve',
    configResolved(config) {
      ;({ base } = config)
    },
    transformIndexHtml() {
      return own
        ? [{ tag: 'script', attrs: { type: 'module' }, children: devRegister(base) }]
        : undefined
    },
    configureServer({ config, middlewares }) {
      findOwn(config.root)
      const scope = decodeURI(config.base)
      middlewares.use((req, res, next) => {
        if (req.url !== config.base + WORKER_FILE) {
          next()
          return
        }
        const send = (script: string) => {
          res.setHeader('content-type', 'text/javascript')
          res.setHeader('cache-control', 'no-cache')
          res.end(script)
        }
        if (own) {
          bundleWorker(config, own).then((code) => send(renderDevWorker(scope, code)), next)
        } else {
          send(renderRemover(scope))
        }
      })
    },
  }

  return {
    plugins: [build, dev],
    async writeWorker(config) {
      const dir = resolve(config.root, config.build.outDir)
      const target = join(dir, WORKER_FILE)
      // the worker compares names as they are in the folder: `/büro/`, not `/b%C3%BCro/`
      const scope = decodeURI(config.base)
      if (pwa.remove) {
        await writeFile(target, renderRemover(scope))
        return
      }
      const keep: string[] = [scope]
      const extra: string[] = []
      const others: string[] = []
      const large: string[] = []
      const html = await readFile(join(dir, 'index.html'), 'utf8')
      const { id } = JSON.parse(await readFile(join(dir, BUILD_ID_FILE), 'utf8')) as { id: string }
      const assets = `${scope}${config.build.assetsDir}/`
      const hashes = [sha256(html)]
      let size = 0
      const files = await collectFiles(dir)
      for (const file of files.toSorted()) {
        const rel = relative(dir, file).split(sep).join('/')
        // What the worker leaves to the server is never loaded: a route may have the same address.
        const isOnline = online.some(
          (mount) => `/${rel}`.startsWith(`${mount}/`) || `/${rel}` === mount,
        )
        if (rel === 'index.html' || rel === WORKER_FILE || isOnline) {
          continue
        }
        const path = scope + rel
        const { size: fileSize } = await stat(file)
        const isNeeded = path.startsWith(assets) || CODE_RE.test(rel)
        const isLarge = fileSize > MAX_FILE_SIZE && !CODE_RE.test(rel)
        // The page asks the server for the build id. No server finds a file with # or ? in its name.
        if (isLarge || rel === BUILD_ID_FILE || /[#?]|\.(?:map|br|gz)$/.test(rel)) {
          others.push(path)
          if (isLarge) {
            large.push(rel)
          }
          continue
        }
        ;(isNeeded ? keep : extra).push(path)
        hashes.push(`${path} ${sha256(await readFile(file))}`)
        size += fileSize
      }
      const code = own && (await bundleWorker(config, own))
      const worker = (buildId: string) =>
        renderWorker(
          {
            scope,
            buildId,
            page: html.includes(id) ? id : '',
            keep,
            extra,
            others,
            assets,
            online,
          },
          code,
        )
      // over the script too: a new version of this plugin, or of the app's own part, is a new build
      const buildId = sha256([worker(''), ...hashes].join('\n')).slice(0, 12)
      await writeFile(target, worker(buildId))
      config.logger.info(
        `[${PLUGIN_NAME}] pwa: ${keep.length + extra.length} files for offline use, ${(size / 1024 / 1024).toFixed(1)} MB`,
      )
      if (large.length > 0) {
        config.logger.info(`[${PLUGIN_NAME}] pwa: over 2 MB, only online: ${large.join(', ')}`)
      }
    },
  }
}
