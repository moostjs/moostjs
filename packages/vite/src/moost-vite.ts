import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Duplex } from 'node:stream'
import type {
  EnvironmentModuleGraph,
  PluginOption,
  ResolvedConfig,
  UserConfig,
  ViteDevServer,
} from 'vite'
import { createFilter, createServerModuleRunner } from 'vite'
import MagicString from 'magic-string'

import {
  ADAPTER_VIRTUAL_PREFIX,
  createAdapterDetector,
  loadAdapterVirtualModule,
} from './adapter-detector'
import { buildIdPlugin } from './build-id'
import { chunkLinksPlugin, preloadPlugin } from './chunk-links'
import { captureMoostInit, patchMoostHandlerLogging } from './moost-logging'
import { EJECT_ALL, mergeCleanup, moostRestartCleanup, VITE_ID_KEY } from './restart-cleanup'
import type { TRestartCleanup } from './restart-cleanup'
import {
  bundledPackagesFromModuleIds,
  compilePackagePatterns,
  findSplitPackages,
  formatSplitPackagesWarning,
  npmPackageName,
  PLUGIN_NO_EXTERNAL,
  RUNTIME_PACKAGE_PATTERNS,
} from './ssr-externals-check'
import { findDevSplitPackages, formatDevSplitPackagesWarning } from './ssr-externals-dev-check'
import { precompressDir } from './precompress'
import type { TPrecompressOptions } from './precompress'
import { createPwa } from './pwa'
import type { TPwaOptions, TPwaRemove } from './pwa'
import { apiMountNoMatch, frontendNoMatch, isPublicFile, resolvePrecompressed } from './prod-static'
import type { TCacheControlOptions, TPrecompressedOptions } from './prod-static'
import {
  DEFAULT_SSR_HEAD,
  DEFAULT_SSR_OUTLET,
  DEFAULT_SSR_STATE,
  entryBasename,
  gatherAllImporters,
  getExternals,
  getLogger,
  getUpgradeListener,
  matchesPrefix,
  normalizePrefixes,
  PLUGIN_NAME,
} from './utils'
import type { TDevMounts, TMoostHttpServerHost, TSSRHttpContextRunner } from './utils'
import { devSSRFallback } from './dev-ssr'
import { SERVER_PLUGIN_NAME, setResponseHeaders, validateHeaders } from './server-middleware'

/** A simple request-response middleware type for Node’s http module. */
type TMiddleware = (req: IncomingMessage, res: ServerResponse) => any

/**
 * Classes that land in the DI registry: every `@Injectable()`, `@Controller()`
 * and `@Interceptor()` class (exported or not) gets `@__VITE_ID(<module id>)`,
 * which drives the per-module eject on reload.
 */
const REG_DI_CLASS = /(^\s*@(Injectable|Controller|Interceptor)\()/gm

/**
 * What a hot reload rebuilds under a kept instance: the class of a constructor parameter, or
 * the `@Inject` key of one that is not typed with a class (a string, or the symbol
 * `@Inject(Class)` stands for).
 */
export type TEjectDependency = Function | string | symbol

export interface TMoostViteDevOptions {
  /**
   * The entry file for the application.
   * This file serves as the main entry point for the build process and SSR server.
   *
   * Example: './src/main.ts'
   */
  entry: string

  /**
   * The port number for the Vite dev server.
   *
   * Default: `3000`.
   */
  port?: number

  /**
   * The hostname or IP address for the Vite dev server.
   * If not specified, defaults to `'localhost'`.
   *
   * Example: '0.0.0.0'
   */
  host?: string

  /**
   * The output directory for the build artifacts.
   *
   * Default to: `'dist'`.
   */
  outDir?: string

  /**
   * The output format for the build artifacts.
   * - `'cjs'`: CommonJS, suitable for Node.js environments.
   * - `'esm'`: ES Module, suitable for modern environments.
   *
   * Default: `'esm'`.
   */
  format?: 'cjs' | 'esm'

  /**
   * Whether to generate source maps for the build output.
   * Source maps are useful for debugging purposes by mapping minified code back to the original source.
   *
   * Default: `true`.
   */
  sourcemap?: boolean
  /**
   * Configuration for defining external dependencies during the build process.
   *
   * This helps in excluding certain modules from the bundled output, reducing the bundle size and
   * allowing them to be resolved at runtime instead. Packages named in Vite's
   * `ssr.noExternal` are bundled all the same; `ssr: { noExternal: true }` bundles
   * every package. `false` alone does not: Vite keeps them external in a server build.
   *
   * Default: `true`.
   */
  externals?:
    | {
        /**
         * Whether to exclude Node.js built-in modules (e.g., `fs`, `path`, `node:fs`) from the build output.
         * If `true`, all Node.js built-ins will be marked as external.
         * Default: `false`.
         */
        node?: boolean
        /**
         * Whether to exclude workspace dependencies (e.g., packages marked with `workspace:*` in `package.json`) from the build output.
         * If `true`, all workspace dependencies will be marked as external.
         * Default: `false`.
         */
        workspace?: boolean
      }
    | boolean
  /**
   * Dev only. Asked before a hot reload ejects (and disposes) an instance of an unchanged module
   * because of a constructor dependency the reload rebuilds: a replaced class, or a value
   * injected by `@Inject` key (every reload builds a new provide registry). Return `false` to
   * keep the instance, and with it the ones that depend on it. Not asked for instances of
   * changed modules, nor on a server restart.
   */
  onEject?: (instance: object, dependency: TEjectDependency) => boolean
  /**
   * Whether to enable local fetch interception for SSR.
   * When enabled, `fetch('/path')` calls are routed to the Moost HTTP adapter
   * in-process instead of making a network request.
   *
   * Set to `false` when running behind Nitro or another framework that
   * manages fetch routing itself. Applies in dev and is baked into the
   * generated production server.
   *
   * Default: `true`.
   */
  ssrFetch?: boolean
  /**
   * Run each SSR render inside an HTTP event context seeded from the incoming
   * page request. SSR-time `fetch('/api/...')` self-calls then inherit the
   * viewer's identity headers (authorization, cookie, accept-language,
   * x-forwarded-for, x-request-id — see the HTTP adapter's `forwardHeaders`
   * option) instead of arriving anonymous, and `Set-Cookie` headers they
   * produce are drained onto the page response. Applies in dev and is baked
   * into the generated production server.
   *
   * Set to `false` to keep SSR self-calls anonymous.
   *
   * Default: `true`.
   */
  ssrFetchForwarding?: boolean
  /**
   * Run Moost as Connect middleware instead of taking over the server.
   * When enabled, Moost runs first and unmatched requests fall through to
   * Vite's default handler (static assets, Vue/React pages, HMR client).
   * With `prefix` configured, requests outside the mount(s) skip the Moost
   * router entirely (fast path), and unmatched routes inside a mount get
   * Moost's 404 (see `prefix`).
   *
   * Use this for fullstack apps where Vite serves the frontend (Vue, React, etc.)
   * and Moost handles API routes.
   *
   * `vite build` stamps the client build with a build id (a
   * `<meta name="moost-build">` in the HTML and a `moost-build.json` file), so
   * an open page can notice a newer deploy: see `watchBuild()` from
   * `@moostjs/vite/client`.
   *
   * Default: `false`.
   */
  middleware?: boolean
  /**
   * URL mount(s) for Moost routes in middleware mode — a single prefix or a
   * list of prefixes. Requests outside every mount skip the Moost router and
   * go straight to the frontend handler (an optimization/guard, in both dev
   * and the generated prod server). A prefix is an API mount: an unmatched
   * route under it gets Moost's own 404 (JSON) in dev and production instead
   * of the SPA shell or an SSR page — set `prefixFallthrough: true` to let it
   * fall through to the frontend. When omitted, every request enters Moost
   * first and unmatched routes fall through to the frontend.
   * Ignored when `middleware` is `false`.
   *
   * Example: `'/api'` or `['/api', '/.well-known']`
   */
  prefix?: string | string[]
  /**
   * Let unmatched routes under `prefix` fall through to the frontend (static
   * files, SPA shell, SSR page) instead of answering Moost's 404.
   * Applies in dev and is baked into the generated production server.
   *
   * Default: `false`.
   */
  prefixFallthrough?: boolean
  /**
   * Vue/React SSR entry module path. Used by the SSR server helper
   * (`@moostjs/vite/server`) for server-side rendering.
   *
   * Example: `'/src/entry-server.ts'`
   */
  ssrEntry?: string
  /**
   * An app that can be installed and opens without a network (a PWA). `vite build` writes a web
   * app manifest and a service worker that keeps the files of the client build on the device.
   * It stores no data, and requests below `prefix` always go to the server. A new version is
   * loaded in the background and used from the next start or reload: see `watchBuild()` and
   * `onInstallable()` of `@moostjs/vite/client`.
   *
   * Needs `middleware: true` and `prefix`, and works without `ssrEntry` only.
   */
  pwa?: TPwaOptions | TPwaRemove
  /**
   * Middleware mode, `vite build`: files that a small start script loads with `import()`, such as
   * `['/src/app.ts']`. The built page links their chunks, what these import and their styles, so
   * the browser gets them beside the start script and not after it. Works without `ssrEntry`
   * only: a rendered page links the files it needs by itself.
   */
  preload?: string[]
  /**
   * HTML placeholder for SSR-rendered content.
   * Default: `'<!--ssr-outlet-->'`
   */
  ssrOutlet?: string
  /**
   * HTML placeholder for SSR state transfer script.
   * Default: `'<!--ssr-state-->'`
   */
  ssrState?: string
  /**
   * HTML placeholder for SSR-rendered `<head>` tags (`<title>`, `<meta>`,
   * canonical, Open Graph, JSON-LD). Place the marker inside `<head>` and return
   * `head` from `render()` to inject per-page tags. Default: `'<!--ssr-head-->'`
   */
  ssrHead?: string
  /**
   * Path to a custom server entry file (e.g., `'./server.ts'`).
   * When provided, this file is used as the production server build entry.
   * When omitted in middleware mode, the plugin auto-generates a minimal
   * production server that serves static files + Moost API (+ SSR if configured).
   */
  serverEntry?: string
  /**
   * Packages to keep external in the production SSR bundle.
   *
   * In middleware mode during `vite build`, the plugin defaults to
   * `ssr.noExternal: true` — every dependency is bundled into the SSR
   * output. This avoids two common failure modes:
   *  - duplicate module instances of packages like `@wooksjs/event-http`
   *    whose Symbol-identity slot keys do not match across instances;
   *  - pnpm strict-resolution failures where externalized transitive deps
   *    are not hoist-accessible from the consumer's `node_modules`.
   *
   * Use `ssrExternal` to opt specific packages OUT of bundling — native
   * bindings (`mongodb`, `ioredis`, anything loading `.node` modules), or
   * stable upstream libraries you'd rather resolve from `node_modules` at
   * runtime (e.g. `['vue', 'vue-router', '@vue/server-renderer']` to drop
   * a megabyte from `dist/server/`).
   *
   * Equivalent to `cfg.ssr.external` — entries from both are concatenated.
   * The standalone `cfg.ssr.external` field works the same way; this
   * plugin option exists for symmetry with `entry`/`ssrEntry`/`prefix`.
   *
   * Only applied in `middleware: true` mode during `vite build`. Dev
   * (`vite serve`) is unaffected: Vite's default externalizer continues
   * to handle node_modules, which is required so CJS-only packages like
   * `@vue/server-renderer` can be loaded by Node's ESM/CJS interop
   * instead of evaluated by Vite's ESM-only SSR module runner. It also keeps
   * the moost/wooks runtime a single (Node-loaded) copy shared by app code and
   * natively loaded dependencies — don't put the runtime in `ssr.noExternal`
   * for dev.
   */
  ssrExternal?: string[]
  /**
   * Verify the SSR module graph for split shared-state packages — in the
   * production build and on the dev server.
   *
   * After the middleware-mode `vite build`, the plugin compares what ended up
   * inside `dist/server` (the bundled packages) with the bare imports left in
   * the output (the externalized ones) and walks the externals' dependency
   * trees. When an external package depends on a bundled watched package, Node
   * loads a second copy of it at runtime — event-context slots, DI registries
   * and `instanceof` checks stop matching in production only — so the build
   * prints a warning naming the package and the fix.
   *
   * On `vite serve` (both modes) the same walk runs against the dev SSR config:
   * an externalized dependency (loaded natively by Node) that depends on a
   * watched package the SSR module runner inlines — forced by `ssr.noExternal`,
   * or a linked workspace package — gets a second copy in dev, and the server
   * prints a warning at startup.
   *
   * Watched by default: `moost`, `@moostjs/*`, `wooks`, `@wooksjs/*`,
   * `@prostojs/infact`, `@prostojs/mate` and `@atscript/*`. Pass
   * `{ packages: [...] }` to watch more: an exact package name (`'lodash'`), a
   * scope/prefix ending with `/` (`'@acme/'`), or a `RegExp`.
   *
   * Default: `true`. Set `false` to silence both checks.
   */
  ssrExternalCheck?: boolean | TSSRExternalCheckOptions
  /**
   * Precompress the client build (middleware mode, `vite build`): after the
   * client environment is built, write a brotli (`.br`, quality 11) and a gzip
   * (`.gz`, level 9) sibling next to every compressible file (js, css, html,
   * svg, json, txt, xml, wasm, … — not source maps, images or woff fonts) of at least
   * 1 KiB, keeping a variant only when it is smaller than the original. Files
   * copied from `public/` are included.
   *
   * The generated production server serves the variant the client accepts
   * (`Accept-Encoding`) with `Content-Encoding` and `Vary: Accept-Encoding`.
   * Costs some build time (brotli 11 is slow but runs once) and dist size.
   *
   * Runs as a `buildApp` hook after the app build, so it also applies when you
   * provide your own `builder.buildApp`. Pass `{ brotli, gzip, threshold,
   * include }` to tune it.
   *
   * Default: `true`. Set `false` to skip it (and to stop the generated server
   * from looking for variants).
   */
  precompress?: boolean | TPrecompressOptions
  /**
   * `Cache-Control` policy baked into the generated production server
   * (middleware mode):
   * - hashed files under the client `build.assetsDir` (`/assets/…`):
   *   `public, max-age=31536000, immutable`;
   * - every other static file (`public/` copies, `favicon.ico`, …): `no-cache`,
   *   revalidated through the `ETag` (`304 Not Modified`);
   * - HTML (SPA fallback, SSR pages): `no-cache`.
   *
   * A `Cache-Control` set by a user middleware, the app or the SSR render's
   * `headers` is never overridden. Keep unhashed files out of `public/assets/`
   * — they would be cached as immutable. Override per class with
   * `{ assets, files, html }` (a header value, or `false` for none) or move the
   * hashed directory with `assetsDir`; `createSSRServer({ cacheControl })`
   * overrides it at runtime.
   *
   * Default: `true`. Set `false` to send no `Cache-Control` from the server.
   */
  cacheControl?: boolean | TCacheControlOptions
  /**
   * Middleware mode: headers set on every response the server sends — Moost
   * routes, SSR pages, the SPA shell and static files — in dev and in the
   * generated production server (e.g. `X-Frame-Options`,
   * `X-Content-Type-Options`, `Referrer-Policy`). They are set first, so a
   * `createSSRServer().use()` middleware, a route or the SSR render's `headers`
   * replace them. A `Cache-Control` here replaces the built-in cache policy.
   * `createSSRServer({ headers })` overrides the whole set. Invalid names or
   * values throw at startup. Ignored, with a warning, in backend mode: Moost
   * answers every request there — use the adapter's `defaultHeaders`.
   */
  headers?: Record<string, string>
}

/** Extra packages the SSR split check should watch on top of its defaults. */
export interface TSSRExternalCheckOptions {
  /**
   * Package names (`'lodash'`), scope/prefix strings ending with `/`
   * (`'@acme/'`) or `RegExp`s, added to the watched set.
   */
  packages?: (string | RegExp)[]
}

/**
 * The main Vite plugin for integrating Moost applications.
 *
 * Features:
 * - **Adapter Detection**: Detects Moost adapter usage (`http`, `cli`, `wf`) and applies relevant configurations.
 * - **Dev Mode Middleware**:
 *   - Patches `MoostHttp.prototype.listen` to register a custom middleware for serving the app via Vite's dev server instead of binding to a port.
 *   - Handles Moost state cleanup and hot module replacement (HMR) during development.
 * - **Class Tracking**: Injects a `__VITE_ID()` decorator into DI classes to enable tracking and cleanup during hot reloads.
 * - **Externals Support**:
 *   - Allows marking Node.js built-in modules and dependencies from `package.json` (optionally excluding workspace dependencies) as external during builds.
 *   - Configured via the `externals` option, which helps reduce bundle size and ensures compatibility with runtime environments.
 * - **Build and Test Friendly**:
 *   - Avoids interfering with Vitest runs by skipping dev-specific behaviors during tests.
 *   - Ensures proper SSR entry setup and Rollup configurations for production builds.
 *
 * @param {TMoostViteDevOptions} options - Configuration options for the Moost Vite plugin.
 * @returns {PluginOption} The configured Vite plugin.
 */
const DEFAULT_SERVER_ENTRY_CODE = `import { createSSRServer } from '@moostjs/vite/server'
const app = await createSSRServer()
await app.listen()
`

function generatedServerEntry(root?: string): string {
  const dir = resolve(root || process.cwd(), 'node_modules', '.moost-vite')
  mkdirSync(dir, { recursive: true })
  const entryPath = resolve(dir, 'server-entry.mjs')
  writeFileSync(entryPath, DEFAULT_SERVER_ENTRY_CODE)
  return entryPath
}

/** Whether `ssr.noExternal` names a package, matched the way Vite does. */
function isNoExternal(
  noExternal: NonNullable<UserConfig['ssr']>['noExternal'],
): (name: string) => boolean {
  if (typeof noExternal === 'boolean' || noExternal === undefined) {
    return () => noExternal === true
  }
  const isLeftOut = createFilter(undefined, noExternal, { resolve: false })
  return (name) => !isLeftOut(name)
}

/** Whether Vite takes this upgrade itself: its own HMR socket, or a `server.proxy` WebSocket. */
function isViteUpgrade(server: ViteDevServer, req: IncomingMessage): boolean {
  if (['vite-hmr', 'vite-ping'].includes(req.headers['sec-websocket-protocol'] ?? '')) {
    return true
  }
  const url = req.url ?? '/'
  return Object.entries(server.config.server.proxy ?? {}).some(([context, proxy]) => {
    const { ws, target } = typeof proxy === 'string' ? { ws: false, target: proxy } : proxy
    return (
      (ws || /^wss?:/.test(String(target))) &&
      (context.startsWith('^') ? new RegExp(context).test(url) : url.startsWith(context))
    )
  })
}

/** Minimal shape of an emitted bundle entry — chunks carry both sides of the split check. */
interface TEmittedEntry {
  type: string
  imports?: string[]
  dynamicImports?: string[]
  moduleIds?: string[]
}

/**
 * Read the emitted SSR bundle: the packages inlined into it (from every chunk's
 * module ids) and the bare specifiers it still imports (the externalized ones).
 */
function scanSsrBundle(bundle: Record<string, TEmittedEntry>): {
  externalIds: Set<string>
  bundledPackages: Set<string>
} {
  const externalIds = new Set<string>()
  const moduleIds: string[] = []
  for (const chunk of Object.values(bundle)) {
    if (chunk.type !== 'chunk') {
      continue
    }
    moduleIds.push(...(chunk.moduleIds ?? []))
    for (const id of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) {
      // chunk-to-chunk imports are listed by file name — skip those
      if (!(id in bundle) && npmPackageName(id)) {
        externalIds.add(id)
      }
    }
  }
  return { externalIds, bundledPackages: bundledPackagesFromModuleIds(moduleIds) }
}

export function moostVite(options: TMoostViteDevOptions): PluginOption {
  const externals = options.externals ?? true
  validateHeaders(options.headers, 'moostVite({ headers })')
  /** The `headers` option: middleware mode only (backend mode: see the warning in configResolved). */
  const headers = options.middleware ? options.headers : undefined

  // Normalize prefix entries: ensure leading slash, strip trailing slash
  const prefixes = normalizePrefixes(options.prefix)
  const pwa =
    options.pwa &&
    createPwa(options.pwa, {
      middleware: options.middleware,
      prefix: prefixes,
      ssrEntry: options.ssrEntry,
    })
  if (options.preload && options.ssrEntry) {
    throw new Error(
      `[${PLUGIN_NAME}] preload: works without \`ssrEntry\` only: a rendered page links the files it needs by itself.`,
    )
  }
  /** The API mounts of the dev server: `createSSRServer()` puts its overrides here. */
  const devMounts: TDevMounts = { prefixes, prefixFallthrough: options.prefixFallthrough === true }

  let moostMiddleware: TMiddleware | null = null
  let localFetchTeardown: (() => void) | null = null
  /**
   * Live ref to the booted MoostHttp instance (from Vite's SSR module graph).
   * Used to run SSR renders inside an HTTP event context (`withHttpContext`)
   * so SSR self-fetches inherit the page request's identity. Exposed on the
   * resolved config for the `createSSRServer()` dev branch; re-pointed on every
   * boot, cleared on eject.
   */
  const moostHttpRef: { current: (TSSRHttpContextRunner & TMoostHttpServerHost) | null } = {
    current: null,
  }
  /** Open sockets the current app upgraded (WebSocket clients); a reload closes them. */
  const upgradedSockets = new Set<Duplex>()
  const ssrForwarding = options.ssrFetchForwarding !== false
  const ssrOutlet = options.ssrOutlet || DEFAULT_SSR_OUTLET
  const ssrState = options.ssrState || DEFAULT_SSR_STATE
  const ssrHead = options.ssrHead || DEFAULT_SSR_HEAD
  const precompress = options.precompress ?? true
  /** The variants the generated prod server negotiates (`__MOOST_PRECOMPRESS__`). */
  const precompressedVariants: TPrecompressedOptions | false =
    precompress === false ? false : resolvePrecompressed(undefined, precompress)
  /** The cache policy baked into the prod server (`__MOOST_CACHE_CONTROL__`). */
  const bakedCacheControl = (cfg: UserConfig): TCacheControlOptions | false => {
    const cacheControl = options.cacheControl ?? true
    if (cacheControl === false) {
      return false
    }
    const custom = cacheControl === true ? {} : cacheControl
    return {
      ...custom,
      assetsDir:
        custom.assetsDir ??
        cfg.environments?.client?.build?.assetsDir ??
        cfg.build?.assetsDir ??
        'assets',
    }
  }
  const splitCheckPatterns = compilePackagePatterns(
    typeof options.ssrExternalCheck === 'object' ? options.ssrExternalCheck.packages : undefined,
  )
  /**
   * Boot-identity stamps (dev-only "mongrel state" diagnostic — a stale pipeline
   * presents as security middleware silently switched off). `bootGeneration` is
   * bumped on every eject; `bootingGeneration` records which generation the
   * in-flight/most recent boot belongs to (set by runReload). When listen()
   * captures a middleware for a boot that is no longer current — e.g. a delayed
   * listen() from a torn boot racing a newer eject — it logs loudly.
   */
  let bootGeneration = 0
  let bootingGeneration = 0
  /** Whether the HTTP listen() patch has ever captured a middleware (i.e. this is an HTTP app). */
  let httpCaptured = false
  /**
   * The `app.init()` promises the current boot handed us (see `captureMoostInit`) —
   * several when one entry boots several apps, none for a boot that never calls
   * `init()`. Reset by `beginBoot()`, consumed by `settleBootInit()`.
   */
  let bootInitPromises: Promise<void>[] = []
  /** DI cleanup awaiting the next reload (module IDs, or EJECT_ALL) — consumed in runReload; see ejectApp. */
  let pendingCleanup: TRestartCleanup | null = null
  /** In middleware mode: maps req → next() for the onNoMatch callback */
  const pendingNextMap = new WeakMap<IncomingMessage, () => void>()

  const adapters = [
    createAdapterDetector('http', (MoostHttp, moduleExports) => {
      MoostHttp.prototype.listen = function (...args: any[]) {
        logger.log(`🔌 ${__DYE_DIM__}Overtaking HTTP.listen`)
        if (bootingGeneration !== bootGeneration) {
          logger.error(
            `⚠️  A stale Moost boot captured the HTTP middleware (boot generation ${bootingGeneration}, latest ${bootGeneration}) — an HMR reload race; a follow-up reload will replace it.`,
          )
        }
        httpCaptured = true
        moostHttpRef.current = this as unknown as typeof moostHttpRef.current
        if (options.middleware) {
          // A request reaching Moost in prefix mode is inside a mount: an API mount answers
          // a route miss with a public file (Vite serves it) or Moost's own 404; otherwise
          // the miss goes on to Vite (frontend, static, HMR).
          const toVite = (req: IncomingMessage) => pendingNextMap.get(req)?.()
          moostMiddleware = this.getServerCb(
            frontendNoMatch(
              this,
              devMounts.prefixes && !devMounts.prefixFallthrough
                ? apiMountNoMatch(
                    (req, res, miss) =>
                      isPublicFile(resolvedConfig?.publicDir, req.url || '/')
                        ? toVite(req)
                        : miss(req, res),
                    this.getServerCb(),
                  )
                : toVite,
            ),
          )
        } else {
          moostMiddleware = this.getServerCb()
        }
        if (options.ssrFetch !== false && moduleExports?.enableLocalFetch) {
          if (localFetchTeardown) {
            localFetchTeardown()
          }
          localFetchTeardown = moduleExports.enableLocalFetch(this)
          logger.log(`🔀 ${__DYE_DIM__}Local fetch enabled for SSR`)
        }
        setTimeout(() => {
          args.filter((a) => typeof a === 'function').forEach((a) => a())
        }, 1)
        return Promise.resolve()
      }
    }),
    createAdapterDetector('cli'),
    createAdapterDetector('wf'),
  ]
  /** A logger instance for plugin debug output. */
  const logger = getLogger()
  let reloadRequired = false
  /** In-flight app reload, shared so concurrent requests await one reload. */
  let reloadPromise: Promise<void> | null = null
  /**
   * Drains any pending Moost app reload before a request is served. Assigned once
   * the SSR module runner exists (see configureServer); a no-op until then.
   */
  let drainReload: () => Promise<void> = () => Promise.resolve()
  /**
   * Last Moost entry import failure. While set, the dev middleware answers matching
   * requests with 502 instead of letting them fall through to the SPA/SSR fallback
   * (which would serve index.html for API routes). Cleared on a successful reload;
   * the next hot update schedules the retry.
   */
  let bootError: unknown = null
  /**
   * Looks up the Moost entry node with the verbatim `options.entry` string — the
   * module graph keys (and memoizes) unresolved urls as-is, so the same spelling
   * that was passed to `runner.import()` is guaranteed to return the very node
   * that import created.
   */
  const getEntryModule = (moduleGraph: EnvironmentModuleGraph) =>
    moduleGraph.getModuleByUrl(options.entry)
  /**
   * Drops the captured Moost app so the next request triggers a full reload:
   * releases the middleware + local fetch, closes the WebSocket connections the
   * app holds (their clients reconnect to the new one) and queues the changed module IDs for
   * DI cleanup. The cleanup itself (infact ejects, wooks reset) is deferred to
   * runReload, under the reload lock: running it here, per hot-update wave,
   * raced in-flight requests and mid-boot imports mutating the same global
   * containers — ejected-but-still-referenced instances were lazily re-created
   * into the OLD pipeline, producing a mongrel half-old/half-new app. Waves
   * arriving before the lazy reload (editor bulk-save storms) coalesce into one
   * pending set and one cleanup.
   */
  const ejectApp = (cleanup: TRestartCleanup) => {
    bootGeneration++
    moostMiddleware = null
    moostHttpRef.current = null
    if (localFetchTeardown) {
      localFetchTeardown()
      localFetchTeardown = null
    }
    for (const socket of upgradedSockets) {
      socket.destroy()
    }
    pendingCleanup = mergeCleanup(pendingCleanup, cleanup)
    reloadRequired = true
  }

  patchMoostHandlerLogging()
  // Why a boot must await init() and not just the entry: see `captureMoostInit`.
  captureMoostInit((promise) => {
    if (bootingGeneration !== bootGeneration) {
      // Same race the listen() capture guards against: a torn boot finishing its
      // init after a newer eject. Ignore it; the follow-up reload replaces it.
      logger.error(
        `⚠️  A stale Moost boot called init() (boot generation ${bootingGeneration}, latest ${bootGeneration}) — an HMR reload race; a follow-up reload will replace it.`,
      )
      return
    }
    bootInitPromises.push(promise)
  })
  /**
   * Readies the process for the next evaluation of the entry — the first boot,
   * a `server.restart()` and every reload alike (they drifted apart once: a
   * restart skipped the adapter step and its app bound the port for real):
   * 1. DI cleanup, awaited: the ejected instances' `@MoostDispose` hooks must
   *    release what they own (connections, consumers, handles) BEFORE the entry
   *    re-imports, or the replacement opens a second copy of the resource.
   * 2. Re-establish the adapter capture. The listen() patch lives on whatever
   *    `MoostHttp.prototype` was evaluated first; a new runner or a re-evaluated
   *    `@moostjs/event-http` hands the entry an unpatched prototype, and
   *    `app.listen()` would bind the port for real → EADDRINUSE. `init()`
   *    re-resolves the adapter through the runner the entry imports from.
   */
  const prepareBoot = async (cleanup: TRestartCleanup) => {
    await moostRestartCleanup(options.onEject, cleanup)
    for (const adapter of adapters) {
      if (adapter.detected) {
        await adapter.init()
      }
    }
  }
  /** Marks the boot about to run as authoritative for the current generation. */
  const beginBoot = () => {
    bootingGeneration = bootGeneration
    bootInitPromises = []
  }
  /**
   * Finishes a boot: awaits the `init()` promise(s) the entry that just executed
   * handed us, so the boot is only "done" once the app is fully initialized —
   * every controller bound, every `@MoostInit` hook run (see `captureMoostInit`).
   * Owns `bootError`: cleared on success, set and logged when an init rejected;
   * returns whether the boot succeeded.
   */
  const settleBootInit = async (): Promise<boolean> => {
    const initPromises = bootInitPromises
    bootInitPromises = []
    try {
      await Promise.all(initPromises)
      bootError = null
      return true
    } catch (error) {
      bootError = error
      logger.error(`✖️  Moost app init failed: ${(error as Error).message}`)
      return false
    }
  }
  /** Answers a request while `bootError` is set (see the gate in configureServer). */
  const answerBootError = (res: ServerResponse) => {
    res.statusCode = 502
    res.setHeader('Content-Type', 'text/plain')
    res.end(`Moost app failed to load: ${(bootError as Error).message}`)
  }
  /**
   * Runs before each dev SSR render (whichever fallback renders: this plugin's or the
   * `createSSRServer()` one): the reload lock — an HMR mid-render would otherwise race
   * ssrLoadModule against a half-ejected app — and the boot-error gate, since the local-fetch
   * hook listen() installed would dispatch SSR self-fetches into a half-bound app.
   */
  const ssrGate = async (res: ServerResponse) => {
    await drainReload()
    if (bootError) {
      answerBootError(res)
      return true
    }
    return false
  }

  /** Set by the middleware-mode `config` hook: the consumer externalized the runtime themselves. */
  let runtimeExternalized = false
  let resolvedConfig: ResolvedConfig | undefined
  /** The server is Vitest's own: it runs test files, which start the apps they need. */
  let underVitest = false

  const pluginConfig: PluginOption = {
    name: PLUGIN_NAME,
    enforce: 'pre',
    config(cfg, env) {
      // Middleware mode: configure multi-environment build
      if (options.middleware) {
        // Bake the Moost backend entry as a real Rollup input so it emits a built
        // file in dist/server (symmetric with how ssrEntry is handled below).
        // Previously __MOOST_ENTRY__ kept the raw dev path (e.g. '/src/main.ts'),
        // which the generated prod server then tried to `import()` at runtime — a
        // leading slash is a filesystem-absolute ESM specifier (file:///src/main.ts),
        // so it crashed with ERR_MODULE_NOT_FOUND. Building it yields
        // `dist/server/<name>.js` and __MOOST_ENTRY__ becomes a relative path
        // resolved next to server.js.
        const entryKeyBase = entryBasename(options.entry).replace(/\.js$/, '') // e.g. 'main'
        // 'server' is the reserved input key for the server entry below.
        const entryKey = entryKeyBase === 'server' ? 'moost-entry' : entryKeyBase

        const serverDefines: Record<string, string> = {
          'process.env.MOOST_DEFERRED_ENV': '"production"',
          __MOOST_ENTRY__: JSON.stringify(`./${entryKey}.js`),
          // `null` (not '/api') when omitted — the prod server must keep the
          // dev contract: no prefix → everything routes through Moost first.
          __MOOST_PREFIX__: JSON.stringify(prefixes ?? null),
          __MOOST_PREFIX_FALLTHROUGH__: JSON.stringify(options.prefixFallthrough === true),
          // Every define the prod server reads is baked unconditionally: it
          // evaluates them all at startup, SSR or not — a missing one is a
          // ReferenceError in a client-only build. `undefined` = no SSR entry.
          __MOOST_SSR_FETCH__: JSON.stringify(options.ssrFetch !== false),
          __MOOST_SSR_FORWARDING__: JSON.stringify(ssrForwarding),
          __MOOST_SSR_ENTRY__: 'undefined',
          __MOOST_SSR_OUTLET__: JSON.stringify(ssrOutlet),
          __MOOST_SSR_STATE__: JSON.stringify(ssrState),
          __MOOST_SSR_HEAD__: JSON.stringify(ssrHead),
          __MOOST_PRECOMPRESS__: JSON.stringify(precompressedVariants),
          __MOOST_CACHE_CONTROL__: JSON.stringify(bakedCacheControl(cfg)),
          __MOOST_HEADERS__: JSON.stringify(options.headers ?? null),
          // Vite's placeholder nonce in the built template, replaced by the render's nonce
          __MOOST_CSP_NONCE__: JSON.stringify(cfg.html?.cspNonce ?? null),
        }

        // Build inputs: server entry + Moost backend entry are always included,
        // SSR entry added when configured.
        const serverEntry = options.serverEntry || generatedServerEntry(cfg.root)
        const ssrInput: Record<string, string> = {
          server: serverEntry,
          [entryKey]: options.entry,
        }

        if (options.ssrEntry) {
          const ssrBasename = entryBasename(options.ssrEntry)
          ssrInput[`ssr/${ssrBasename.replace(/\.js$/, '')}`] = options.ssrEntry
          serverDefines.__MOOST_SSR_ENTRY__ = JSON.stringify(`./ssr/${ssrBasename}`)
        }

        // Nitro pattern: clean once upfront, emptyOutDir: false on all environments
        const outDir = cfg.build?.outDir || 'dist'

        // Default: bundle every dep into the SSR build (`noExternal: true`) to
        // avoid duplicate-module instances (Symbol-identity slot keys mismatch)
        // and pnpm transitive-dep leaks. Dev defaults to a selective allowlist
        // because bundling CJS-only deps would break Vite's ESM-only SSR module
        // runner. If the consumer sets their own `ssr.noExternal`, honor it
        // literally — but always include `@moostjs/vite` so the `define:`
        // substitutions in `prod-server.mjs` still land.
        const isBuild = env.command === 'build'
        const userNoExternal = cfg.ssr?.noExternal
        let ssrNoExternal: true | (string | RegExp)[] =
          userNoExternal === true
            ? true
            : userNoExternal !== undefined
              ? [
                  ...(Array.isArray(userNoExternal) ? userNoExternal : [userNoExternal]),
                  PLUGIN_NO_EXTERNAL,
                ]
              : isBuild
                ? true
                : [PLUGIN_NO_EXTERNAL]

        // In build, concat the consumer's explicit `ssr.external` (string list)
        // with the plugin's `ssrExternal` option (for native bindings etc.).
        // If the consumer set `ssr.external: true` we leave the concat empty —
        // `noExternal: true` is the policy and `true` on both sides is incoherent.
        const userExternal = cfg.ssr?.external
        const ssrExternal: string[] | undefined = isBuild
          ? [...(Array.isArray(userExternal) ? userExternal : []), ...(options.ssrExternal ?? [])]
          : undefined

        // Single-instance guard for the moost/wooks runtime.
        //
        // moost + wooks rely on per-module Symbol slot keys (cached()/key()). If
        // the same logical package is reachable on two paths — bundled in one place,
        // externalized in another — each path mints its own Symbols and event-context
        // lookups (useRequest/useHeaders/useAuthorization) read `undefined` at runtime.
        // (Dev keeps the runtime external — Node's single copy — see the dev check.)
        //
        // The bundle-everything default (`noExternal: true`, i.e. true / undefined-in-
        // build above) already yields one instance. The split only appears once the
        // consumer opts into an explicit `noExternal` list (e.g. to bundle `.as`-
        // shipping packages like `@aooth/*` for unplugin-atscript): everything not
        // listed is externalized, so external `moost` uses one `@wooksjs` copy while a
        // bundled listed package pulls in a second. Force the runtime to be bundled
        // alongside the listed packages so there is a single instance — unless the
        // consumer has explicitly externalized the runtime themselves (e.g.
        // `ssr.external: ['@wooksjs/event-http', ...]`), in which case their coherent
        // all-external setup is left intact.
        runtimeExternalized = (ssrExternal ?? []).some(
          (e) => typeof e === 'string' && RUNTIME_PACKAGE_PATTERNS.some((re) => re.test(e)),
        )
        if (isBuild && Array.isArray(ssrNoExternal) && !runtimeExternalized) {
          ssrNoExternal = [...ssrNoExternal, ...RUNTIME_PACKAGE_PATTERNS]
        }

        return {
          // SSR needs 'custom' to disable Vite's default HTML serving; SPA keeps default
          ...(options.ssrEntry && { appType: 'custom' as const }),
          ssr: {
            noExternal: ssrNoExternal,
            ...(ssrExternal && ssrExternal.length > 0 ? { external: ssrExternal } : {}),
          },
          builder: {
            async buildApp(builder: any) {
              rmSync(resolve(cfg.root || process.cwd(), outDir), { recursive: true, force: true })
              for (const env of Object.values(builder.environments) as any[]) {
                await builder.build(env)
              }
            },
          },
          environments: {
            client: {
              build: {
                outDir: `${outDir}/client`,
                emptyOutDir: false,
                ...(options.ssrEntry && { ssrManifest: true }),
              },
            },
            ssr: {
              build: {
                outDir: `${outDir}/server`,
                emptyOutDir: false,
                minify: false,
                sourcemap: !!(options.sourcemap ?? true),
                rollupOptions: {
                  input: ssrInput,
                  output: { format: 'esm' },
                },
              },
              define: serverDefines,
            },
          },
        }
      }

      // Moost-first mode: configure for backend SSR build.
      const entry = cfg.build?.rollupOptions?.input || options.entry
      const outfile = typeof entry === 'string' ? entryBasename(entry) : undefined

      return {
        server: {
          port: cfg.server?.port || options.port || 3000,
          host: cfg.server?.host || options.host,
        },
        optimizeDeps: {
          noDiscovery:
            cfg.optimizeDeps?.noDiscovery === undefined ? true : cfg.optimizeDeps.noDiscovery,
        },
        build: {
          // Vite 8 rejects a bare 'node'. A fixed floor (the oldest Node line Vite 8 runs on)
          // keeps the output the same whichever Node runs the build, and runs on any newer one.
          target: cfg.build?.target ?? 'node20',
          outDir: cfg.build?.outDir || options.outDir || 'dist',
          ssr: cfg.build?.ssr ?? true,
          minify: cfg.build?.minify || false,
          sourcemap: !!(options.sourcemap ?? true),
          rollupOptions: {
            external:
              cfg.build?.rollupOptions?.external ||
              (externals === false
                ? []
                : getExternals({
                    node: Boolean(externals === true || externals?.node),
                    workspace: Boolean(externals === true || externals?.workspace),
                    bundled: isNoExternal(cfg.ssr?.noExternal),
                  })),
            input: entry,
            output: {
              format: options.format,
              entryFileNames: outfile,
              ...cfg.build?.rollupOptions?.output,
            },
          },
        },
      }
    },

    /**
     * Warn about a development build, then precompress the client build (see
     * `precompress`). A `post` buildApp hook runs once per `vite build` (unlike
     * `configResolved`, which middleware mode resolves once per environment too),
     * after the config-level `builder.buildApp` — the plugin's own or a consumer
     * override — so the client output (incl. `public/` copies) is final.
     */
    buildApp: {
      order: 'post',
      async handler(builder) {
        if (!builder.config.isProduction) {
          builder.config.logger.warn(
            `[${PLUGIN_NAME}] \`vite build\` made a development build (\`import.meta.env.DEV\` is ` +
              'true, bundled libraries such as Vue use their development builds), usually from ' +
              '`NODE_ENV=development` in a `.env` file — build with `NODE_ENV=production` in the ' +
              'environment, or keep `NODE_ENV` out of `.env` files.',
          )
        }
        const client = builder.environments.client
        if (!options.middleware || !client?.isBuilt || client.config.build.write === false) {
          return
        }
        await pwa?.writeWorker(client.config)
        if (precompress === false) {
          return
        }
        const { root, build } = client.config
        const result = await precompressDir(resolve(root, build.outDir), {
          ...(precompress === true ? {} : precompress),
          // With SSR the root index.html is a template, never served as a file.
          exclude: options.ssrEntry ? (rel) => rel === 'index.html' : undefined,
        })
        if (result.files > 0) {
          client.logger.info(
            `[${PLUGIN_NAME}] precompressed ${result.files} client files (${result.brotli} .br, ${result.gzip} .gz)`,
          )
        }
      },
    },

    /**
     * Expose plugin options on the resolved config for the SSR server helper.
     * In dev mode, createSSRServer() reads these after createViteServer() returns.
     */
    configResolved(config) {
      ;(config as Record<string, unknown>).__moostViteOptions = {
        entry: options.entry,
        ssrEntry: options.ssrEntry,
        serverEntry: options.serverEntry,
        prefix: prefixes,
        prefixFallthrough: options.prefixFallthrough,
        ssrOutlet: options.ssrOutlet,
        ssrState: options.ssrState,
        ssrHead: options.ssrHead,
        ssrFetchForwarding: options.ssrFetchForwarding,
        headers,
      }
      ;(config as Record<string, unknown>).__moostViteDevMounts = devMounts
      ;(config as Record<string, unknown>).__moostViteHttpRef = moostHttpRef
      ;(config as Record<string, unknown>).__moostViteSsrGate = ssrGate
      resolvedConfig = config
      underVitest = config.plugins?.some(({ name }) => /^vitest(?::|$)/.test(name)) ?? false
      if (options.headers && !options.middleware) {
        config.logger.warn(
          `[${PLUGIN_NAME}] The \`headers\` option applies in middleware mode only and is ignored: ` +
            'in backend mode Moost answers every request itself, in dev and in production — ' +
            'set the headers with `new MoostHttp({ defaultHeaders })` instead.',
        )
      }
    },

    /**
     * Post-build check for split shared-state packages in the SSR output (see
     * `ssrExternalCheck`). The guard above keeps the runtime a single instance
     * but cannot see the mirror case: an externalized dependency that itself
     * depends on a bundled package loads a second copy from node_modules at
     * runtime. The emitted chunks carry both sides of that comparison — module
     * ids for what was bundled, bare specifiers for what stayed external — so
     * read those instead of re-deriving Vite's externalization.
     */
    generateBundle(_outputOptions, bundle) {
      const cfg = resolvedConfig
      if (
        !cfg ||
        cfg.command !== 'build' ||
        !options.middleware ||
        options.ssrExternalCheck === false ||
        this.environment?.name !== 'ssr'
      ) {
        return
      }
      const { externalIds, bundledPackages } = scanSsrBundle(bundle)
      const splits = findSplitPackages({
        root: cfg.root,
        externalIds,
        bundledPackages,
        patterns: splitCheckPatterns,
      })
      if (splits.length > 0) {
        cfg.logger.warn(`\n[${PLUGIN_NAME}] ${formatSplitPackagesWarning(splits)}\n`)
      }
    },

    /**
     * Transforms TypeScript source to:
     * - Detect `@moostjs/event-http` usage and patch `.listen()`.
     * - Inject `__VITE_ID(import.meta.filename)` for classes.
     */
    async transform(code, id) {
      // only the dev server captures the app and ejects classes: a build has no use for it
      if (underVitest || resolvedConfig?.command === 'build' || !id.endsWith('.ts')) {
        return null
      }

      for (const adapter of adapters) {
        if (!adapter.detected && adapter.regex.test(code)) {
          await adapter.init()
        }
      }

      // Inject a decorator to track the file ID on every DI class of the module
      // (`search` ignores the regex's global `lastIndex` state)
      if (code.search(REG_DI_CLASS) !== -1) {
        const s = new MagicString(code)
        s.replace(REG_DI_CLASS, '\n@__VITE_ID(import.meta.filename)\n$1')
        s.prepend(`import { __VITE_ID } from 'virtual:vite-id'\n\n`)
        return {
          code: s.toString(),
          map: s.generateMap({ hires: true }),
        }
      }
      return null
    },

    /**
     * Resolves our "virtual:vite-id" module and the adapter re-export modules
     * the detector loads adapters through (`ADAPTER_VIRTUAL_PREFIX`).
     */
    resolveId(id) {
      if (id === 'virtual:vite-id' || id.startsWith(ADAPTER_VIRTUAL_PREFIX)) {
        return `\0${id}`
      }
    },

    /**
     * Provides the code for "virtual:vite-id".
     * It exports a `__VITE_ID(id)` function that stamps a class with its module id (`readViteId`).
     */
    load(id) {
      const adapterModule = loadAdapterVirtualModule(id)
      if (adapterModule !== undefined) {
        return { code: adapterModule, map: null }
      }
      if (id === '\0virtual:vite-id') {
        return {
          code: `
          import { getMoostMate } from "moost";
          const mate = getMoostMate();
          export function __VITE_ID(id) {
            return mate.decorate(${JSON.stringify(VITE_ID_KEY)}, id)
          }
        `,
          map: null,
        }
      }
    },

    /**
     * Configure the dev server:
     * - Cleans up any existing Moost state.
     * - Loads the SSR entry (causing the app to initialize).
     * - Hooks into the server middlewares to use our Moost callback.
     */
    async configureServer(server) {
      if (underVitest) {
        return
      }
      // Pull-based runner: with HMR enabled, Vite's default ssr hot-update path
      // (taken by files outside the Moost entry graph) ends in a `full-reload`
      // payload that would make the runner clear its cache and re-import the entry
      // outside the drainReload lock — with a fresh, unpatched MoostHttp.prototype,
      // so app.listen() would bind a real port. All reloads go through runReload.
      const runner = createServerModuleRunner(server.environments.ssr, { hmr: false })
      const ssrImport = (id: string) => runner.import(id)
      // Reset closure state from a previous server: a stale bootError / pending
      // reload would 502 or double-boot the fresh server below. Inline plugin
      // instances are reused across server.restart(); with a config file the
      // factory re-runs instead (Vite re-imports the config) and a NEW instance
      // takes over — safe because the process-wide init patch has a single slot
      // that the newest instance fills (see `captureMoostInit`).
      bootError = null
      reloadRequired = false
      reloadPromise = null
      pendingCleanup = null
      beginBoot()

      // Serialize app reloads. On HMR, hotUpdate() nulls moostMiddleware and sets
      // reloadRequired; the next request lazily re-imports the entry. Without a lock,
      // a request arriving while the re-import is in flight would slip past into a
      // half-initialized app (null middleware / "controller.instance" not yet set)
      // and 500. The while-loop also covers a new hot update firing mid-reload: the
      // request keeps draining until no reload is pending.
      const runReload = () => {
        reloadRequired = false
        console.log()
        logger.debug('🚀 Reloading Moost App...')
        console.log()
        return (async () => {
          try {
            // This boot serves the latest eject generation; a listen() capture
            // arriving for an older generation is a torn boot (see the stamps).
            beginBoot()
            // Consume the pending eject cleanup under the reload lock (see ejectApp).
            const cleanup = pendingCleanup ?? EJECT_ALL
            pendingCleanup = null
            await prepareBoot(cleanup)
            // hotUpdate() invalidates the entry node, so this import re-executes the
            // entry (re-running listen() → re-capturing the middleware). Backstop for
            // any path that left the entry node fresh: a cached import would be a
            // silent no-op and strand the middleware at null, so invalidate first.
            const entryModule = await getEntryModule(server.environments.ssr.moduleGraph)
            if (entryModule?.transformResult) {
              server.environments.ssr.moduleGraph.invalidateModule(entryModule)
            }
            await ssrImport(options.entry)
            // The entry is only evaluated at this point; `init()` is typically
            // still in flight (the documented order leaves it un-awaited). The
            // reload is not finished — and drainReload must not release the
            // waiting requests — until it settles.
            if ((await settleBootInit()) && httpCaptured && !moostMiddleware) {
              // The entry re-executed but listen() never re-captured a
              // middleware — requests would silently fall through to the
              // frontend handler. Surface it instead of serving wrong answers.
              logger.error(
                `⚠️  Moost app reloaded but no HTTP middleware was captured — the entry did not re-run listen().`,
              )
            }
          } catch (error) {
            // Swallow instead of letting the rejection escape into connect (which
            // would hang the request): the middleware serves 502 while bootError is
            // set, and the next hot update schedules the retry.
            bootError = error
            logger.error(`✖️  Failed to reload Moost App: ${(error as Error).message}`)
          }
          await new Promise((resolve) => setTimeout(resolve, 1))
        })().finally(() => {
          reloadPromise = null
        })
      }
      drainReload = async () => {
        while (reloadRequired || reloadPromise) {
          if (!reloadPromise) {
            reloadPromise = runReload()
          }
          await reloadPromise
        }
      }

      // Dev counterpart of the post-build split check (see `ssrExternalCheck`).
      if (options.ssrExternalCheck !== false) {
        const splits = findDevSplitPackages({
          root: server.config.root,
          config: server.environments.ssr.config.resolve,
          patterns: splitCheckPatterns,
        })
        if (splits.length > 0) {
          server.config.logger.warn(`\n[${PLUGIN_NAME}] ${formatDevSplitPackagesWarning(splits)}\n`)
        }
      }

      // Wire up SSR module loading so adapter detection patches
      // the same module instances that the SSR app will use.
      for (const adapter of adapters) {
        adapter.ssrLoadModule = ssrImport
      }

      // A server (re)start boots from a fresh runner: nothing survives it.
      await prepareBoot(EJECT_ALL)

      // Import the SSR entry so the app initializes
      // (MoostHttp.listen is patched, so no actual server is spawned).
      await ssrImport(options.entry)
      // …and for the app to be initialized, not merely evaluated, BEFORE the
      // middleware is attached below — so the initial boot cannot serve a
      // half-bound app either (reloads are covered by drainReload). A failing init
      // sets bootError instead of taking the dev server down; the next hot update
      // retries. See `captureMoostInit`.
      await settleBootInit()

      // WebSocket upgrades go to the app that is current when they arrive. `prefix` does not
      // apply: it separates API routes from pages, and an upgrade never asks for a page.
      server.httpServer?.on(
        'upgrade',
        async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
          if (isViteUpgrade(server, req)) {
            return
          }
          socket.on('error', () => socket.destroy())
          await drainReload()
          if (bootError) {
            socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
            return
          }
          const upgrade = getUpgradeListener(moostHttpRef.current)
          if (upgrade && !socket.destroyed) {
            upgradedSockets.add(socket)
            socket.once('close', () => upgradedSockets.delete(socket))
            upgrade(req, socket, head)
          }
        },
      )

      // Attach Moost as a middleware if present
      server.middlewares.use(async (req, res, next) => {
        await drainReload()

        // In middleware mode with prefix: skip Moost for non-matching paths (fast path)
        const mounts = options.middleware ? devMounts.prefixes : undefined
        if (mounts && !matchesPrefix(req.url || '', mounts)) {
          return next()
        }

        if (bootError) {
          // Checked BEFORE the captured middleware (see `captureMoostInit`), and
          // answered explicitly rather than falling through to the SPA/SSR
          // fallback, which would serve index.html for API routes.
          answerBootError(res)
          return
        }
        if (moostMiddleware) {
          if (options.middleware) {
            pendingNextMap.set(req, next)
            moostMiddleware(req, res)
            return
          }
          return moostMiddleware(req, res)
        }
        next()
      })
    },

    /**
     * Scoped Moost hot reload. The hook runs once per environment:
     * - Client (and custom) environments are never touched, so Vite's default HMR
     *   keeps delivering browser updates for client-side ts/js/vue modules.
     * - In the ssr environment, only changes whose importer chain reaches the Moost
     *   entry trigger an app reload: collect importers for DI cleanup, invalidate
     *   them (entry included, so the re-import re-executes), eject affected DI
     *   instances and schedule the reload.
     * - ssr modules outside the entry graph (e.g. the ssrEntry render graph) take
     *   Vite's default invalidation, so the next SSR render picks them up without
     *   rebooting Moost.
     */
    async hotUpdate({ file, modules }) {
      if (underVitest) {
        return
      }
      if (this.environment.name !== 'ssr' || modules.length === 0) {
        return
      }
      const { moduleGraph } = this.environment
      const entryModule = await getEntryModule(moduleGraph)
      const importerSets = modules.map((mod) => gatherAllImporters(mod))
      // gatherAllImporters includes the start node, so editing the entry itself matches too
      if (entryModule && !importerSets.some((importers) => importers.has(entryModule))) {
        return
      }
      logger.debug(`🔃 Hot update: ${file}`)
      const cleanupInstances = new Set<string>()
      for (const importers of importerSets) {
        for (const impModule of importers) {
          if (impModule.id) {
            cleanupInstances.add(impModule.id)
          }
        }
      }
      for (const mod of modules) {
        moduleGraph.invalidateModule(mod)
      }
      if (entryModule) {
        // Guarantee the next runReload() re-executes the entry even if importer
        // propagation stopped short of it for any reason.
        moduleGraph.invalidateModule(entryModule)
        ejectApp(cleanupInstances)
      } else {
        // Entry node not resolvable (it was never imported) — fail open with a
        // full invalidation so the scheduled reload re-executes everything,
        // and therefore rebuilds (ejects and disposes) every DI instance.
        moduleGraph.invalidateAll()
        ejectApp(EJECT_ALL)
      }
      // Handled: suppress Vite's default ssr hot update for these modules
      return []
    },
  }

  // SSR fallback plugin: runs after Vite's internal middleware
  const ssrFallbackPlugin: PluginOption =
    options.middleware && options.ssrEntry
      ? {
          name: `${PLUGIN_NAME}:ssr-fallback`,
          configureServer(server) {
            // Under createSSRServer() its own plugin registers the fallback (with its overrides)
            if (server.config.plugins.some((p) => p.name === SERVER_PLUGIN_NAME)) {
              return
            }
            const fallback = devSSRFallback(server, {
              ssrEntry: options.ssrEntry!,
              markers: { ssrOutlet, ssrState, ssrHead },
              http: () => (ssrForwarding ? moostHttpRef.current : null),
              gate: ssrGate,
            })
            // Return post-hook so this runs AFTER Vite's internal middleware
            return () => {
              server.middlewares.use(fallback)
            }
          },
        }
      : null

  // `headers` on every dev response: a `pre` hook registers it ahead of the other middlewares
  // (only Vite's request checks, host validation and CORS run first). Under createSSRServer()
  // its own plugin applies them (before the use() middlewares, and with its `headers`
  // override), so this one stands down.
  const headersPlugin: PluginOption = headers
    ? {
        name: `${PLUGIN_NAME}:headers`,
        enforce: 'pre',
        configureServer: {
          order: 'pre',
          handler(server) {
            if (server.config.plugins.some((p) => p.name === SERVER_PLUGIN_NAME)) {
              return
            }
            server.middlewares.use((_req, res, next) => {
              setResponseHeaders(res, headers)
              next()
            })
          },
        },
      }
    : null

  return [
    pluginConfig,
    ssrFallbackPlugin,
    headersPlugin,
    options.middleware ? buildIdPlugin() : null,
    options.middleware && options.ssrEntry ? chunkLinksPlugin() : null,
    options.middleware && options.preload ? preloadPlugin(options.preload) : null,
    ...(pwa?.plugins ?? []),
  ]
}
