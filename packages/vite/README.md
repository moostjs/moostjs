# @moostjs/vite

Vite dev plugin for [Moost](https://moost.org). Enables hot module replacement for Moost HTTP applications during development, automatic adapter detection, and production build configuration.

Supports two modes:

- **Backend mode** (default) — Moost owns the server, Vite provides HMR and TypeScript transforms
- **Middleware mode** — Vite serves the frontend (Vue, React, etc.), Moost handles API routes as middleware

## Installation

```bash
npm install @moostjs/vite --save-dev
```

## Backend Mode (default)

For pure API servers where Moost handles all HTTP requests. Vite is used as a dev tool for HMR and decorator transforms.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { moostVite } from '@moostjs/vite'

export default defineConfig({
  plugins: [
    moostVite({
      entry: './src/main.ts',
    }),
  ],
})
```

```ts
// src/main.ts
import { Moost, Param } from 'moost'
import { MoostHttp, Get } from '@moostjs/event-http'

class App extends Moost {
  @Get('hello/:name')
  hello(@Param('name') name: string) {
    return { message: `Hello ${name}!` }
  }
}

const app = new App()
const http = new MoostHttp()
app.adapter(http).listen(3000)
app.init()
```

Run with `vite dev`. The plugin patches `MoostHttp.listen()` so Moost doesn't bind a port — Vite's dev server handles HTTP instead. Controller changes trigger HMR with automatic DI cleanup.

## Middleware Mode

For fullstack apps where Vite serves the frontend and Moost handles API routes. Unmatched requests fall through to Vite's default handler (static assets, Vue/React pages, HMR client).

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { moostVite } from '@moostjs/vite'

export default defineConfig({
  plugins: [
    vue(),
    moostVite({
      entry: './src/api/main.ts',
      middleware: true,
    }),
  ],
})
```

```ts
// src/api/main.ts
import { Moost, Param } from 'moost'
import { MoostHttp, Get } from '@moostjs/event-http'

class ApiController extends Moost {
  @Get('api/hello/:name')
  hello(@Param('name') name: string) {
    return { message: `Hello ${name}!` }
  }
}

const app = new ApiController()
const http = new MoostHttp()
app.adapter(http).listen(3000)
app.init()
```

Requests matching Moost routes (e.g. `/api/hello/world`) are handled by Moost with the full pipeline (interceptors, DI, validation). Everything else (`/`, `/about`, static assets) falls through to Vite.

The optional `prefix` option declares the API mount(s) (a string or a list) — requests outside every mount skip Moost entirely, and an unmatched route under a mount gets Moost's `404` JSON error instead of the frontend's `index.html` — a static file under the mount (e.g. `/.well-known/security.txt`) is still served for `GET`/`HEAD` — and `prefixFallthrough: true` lets unmatched routes fall through instead:

```ts
moostVite({
  entry: './src/api/main.ts',
  middleware: true,
  prefix: '/api',
})
```

Without `prefix`, every request enters Moost first and unmatched routes fall through to the frontend — in dev and in the generated production server alike.

## SSR Mode

Add `ssrEntry` to enable server-side rendering. The plugin handles everything automatically — SSR rendering in dev, multi-environment builds for production:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  ssrEntry: '/src/entry-server.ts',
})
```

In dev, the plugin adds an SSR fallback middleware that renders pages on the server using your `entry-server.ts`. In production, `vite build` produces three bundles in a single pass:

- **client** — optimized browser assets (`dist/client/`)
- **ssr** — server-side render function (`dist/server/ssr/`)
- **server** — production Node.js server (`dist/server/server.js`)

### Render Contract

Your SSR entry exports a `render(url)` that returns HTML plus optional metadata. Only `html` is required — every other field is optional, so `{ html }` (or `{ html, state }`) is a complete result:

```ts
// entry-server.ts
import type { TSSRRenderResult } from '@moostjs/vite/server'

export async function render(url: string): Promise<TSSRRenderResult> {
  // ...render your app for `url`...
  return {
    html, // → substituted into `<!--ssr-outlet-->`
    state, // → wrapped as <script>window.__SSR_STATE__=…</script> at `<!--ssr-state-->`
    head, // → per-page <head> tags injected at `<!--ssr-head-->`
    status, // → HTTP status code (default 200) — e.g. 404 for an unknown slug
    headers, // → extra response headers — e.g. cache-control, or location with status: 301
  }
}
```

The three markers (`ssrOutlet`, `ssrState`, `ssrHead`) are plain string replacements — a marker missing from `index.html` is simply skipped. Put `<!--ssr-head-->` inside `<head>` to get crawler-visible per-page `<title>` / `<meta>` / canonical / Open Graph / JSON-LD tags. `head` is exactly the string a head manager emits (e.g. unhead's `renderSSRHead(head).headTags`).

`status` and `headers` give the render control over the response: return `status: 404` for a real not-found (crawlers treat soft-404s worse), set `cache-control`, or redirect with `status: 301` + `headers: { location: '/new-url' }`. Headers are applied after the default `Content-Type: text/html`, so a render may override it.

The server escapes every `<` in `state`, so user data cannot close the script. `HEAD` requests are rendered like `GET` and answered without the body. A render that throws is logged and answered with a plain-text, uncacheable `500` without the error message; for your own error page, catch inside `render()` and return `{ status: 500, html, headers }`.

### SPA Mode

Omit `ssrEntry` and Vite serves the app as a standard SPA. The production build still generates a server that serves static files and API routes — it just skips server-side rendering.

### Compression and Caching

In middleware mode the production build and the generated server handle static compression and caching by default:

- **Precompression** (`precompress`, default on): after the client build, `.br` (brotli 11) and `.gz` (gzip 9) copies are written next to compressible files in `dist/client/` (js, css, html, svg, json, txt, xml, wasm — not source maps; files of at least 1 KiB, kept only when smaller). The server serves the copy the browser accepts, with `Content-Encoding` and `Vary: Accept-Encoding`. Tune with `{ brotli, gzip, threshold, include }` or disable with `false`.
- **Cache headers** (`cacheControl`, default on): hashed files under `build.assetsDir` (`/assets/…`) get `public, max-age=31536000, immutable`; other static files and HTML pages (SPA fallback, SSR) get `no-cache`, and static files revalidate through their `ETag` (`304`). A `Cache-Control` set by your middleware, the app or the SSR render is never overridden. Override per class with `{ assets, assetsDir, files, html }` or disable with `false`.

`createSSRServer({ precompressed, cacheControl })` overrides both at runtime. Dynamic responses are not covered: compress API responses in the app with `new MoostHttp({ compression: true })` and `@Compress()`, and SSR HTML with a compression middleware in a custom server entry. Keep unhashed files out of `public/assets/`: they would be cached as immutable. Details: [Compression and Caching](https://moost.org/webapp/vite#compression-and-caching).

### Reloading Open Pages After a Deploy

A page that is already open keeps running the release it was loaded with, and after a deploy the old release's lazy chunks are gone from the server. In middleware mode, `vite build` stamps every client build (SPA and SSR) with a build id: `<meta name="moost-build">` in the HTML and `moost-build.json` at the root of `dist/client/`, which the generated server sends with `Cache-Control: no-store` whatever `cacheControl.files` says (none with `cacheControl: false`). The same sources give the same id; `vite serve` stamps nothing.

`watchBuild()` from `@moostjs/vite/client` tells your app when the server runs a newer build; your app decides when to reload:

```ts
// src/entry-client.ts
import { watchBuild } from '@moostjs/vite/client'

let reloadOnNavigation: (() => boolean) | undefined

watchBuild({
  onNewBuild(reload) {
    if (hasUnsavedChanges()) {
      reloadOnNavigation = reload // switch on the next route change
    } else {
      reload() // nothing to lose: switch now
    }
  },
})

router.afterEach(() => {
  reloadOnNavigation?.()
})
```

It checks when the page becomes visible again, is restored from the back/forward cache or the device comes back online, at most once per `interval` (default one minute), and calls `onNewBuild(reload, { current, latest })` once per new build; failed checks are ignored, and a network error is retried once after 5 seconds. `reload()` reloads at most once a minute per tab (it returns `false` otherwise), so a broken deploy cannot cause a reload loop. When a lazy chunk fails to load (`vite:preloadError`), it reloads under the same guard and suppresses further preload errors while the page reloads; `reloadOnPreloadError: false` turns that off. Without the build id (dev, SSR render) it does nothing. For a "check for updates" button, `checkBuild()` asks the server at once and resolves `{ current, latest }`, or `null` when that is unknown (no build id, failed request); it does not reload. Details: [Reloading Open Pages After a Deploy](https://moost.org/webapp/vite#reloading-open-pages-after-a-deploy).

### WebSockets

An app with an HTTP-integrated WebSocket adapter (`new MoostWs({ httpApp: http })`) needs no extra configuration: the dev server and the generated production server hand every WebSocket upgrade to it (Vite keeps its own HMR socket and `server.proxy` WebSockets). In dev, a reload closes the open connections, so clients reconnect to the new code.

### Custom Server Entry

By default, `vite build` auto-generates a minimal production server. If you need custom middleware (compression of SSR responses, auth, logging), provide your own server file:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  ssrEntry: '/src/entry-server.ts',
  serverEntry: './server.ts',
})
```

```ts
// server.ts
import { createSSRServer } from '@moostjs/vite/server'

const app = await createSSRServer()
// app.use(compression()) // SSR HTML; static files are precompressed, API uses MoostHttp({ compression })
await app.listen()
```

`createSSRServer` handles dev/prod branching — in dev it creates a Vite dev server, in prod it serves built assets with `sirv`.

### SSR Bundle Size

By default, `vite build` in middleware mode sets `ssr.noExternal: true` — every dependency is bundled into the SSR output. This is the safe default for two reasons:

- **Symbol-identity slot keys** — packages like `@wooksjs/event-http` use `Symbol()` for internal slot keys. If the same package is reachable via both an externalized path (Node ESM at runtime) and a bundled path (rolldown inlines it transitively), each module instance creates fresh Symbols and slot lookups miss. Bundling everything yields a single instance per package.
- **pnpm strict resolution** — externalized transitive deps may not be hoist-accessible from the consumer's top-level `node_modules`.

For a real frontend with Vue/Vue Router/etc., the resulting `dist/server/` can exceed a megabyte. To externalize stable upstream libraries and shrink the bundle, set `ssr.external` (or the equivalent `ssrExternal` plugin option):

```ts
// vite.config.ts
export default defineConfig({
  ssr: {
    external: ['vue', 'vue-router', '@vue/server-renderer'],
  },
  plugins: [
    vue(),
    moostVite({
      entry: '/src/main.ts',
      middleware: true,
      prefix: '/api',
      ssrEntry: '/src/entry-server.ts',
    }),
  ],
})
```

**Safe to externalize:** publicly-published, semver-stable libraries that ship a single canonical build (Vue, Vue Router, `@vue/server-renderer`, VueUse, etc.). Node's ESM resolver loads them once and identity is shared between `server.js` and the SSR entry.

**Don't externalize:** workspace packages (`workspace:*`), anything that uses `Symbol()` as a public slot key (Moost, wooks, atscript), anything not reliably hoisted by pnpm.

You can also opt out of bundle-everything by setting `ssr.noExternal` to an explicit list — the plugin honors it, appending `/^@moostjs\/vite($|\/)/` (so its own `define:` substitutions still land) plus, unless you externalize the runtime yourself, the moost/wooks runtime patterns described below:

```ts
ssr: {
  noExternal: [/^@aooth\//, /^@atscript\//],
  external: ['vue', 'vue-router'],
}
```

When you use an explicit `noExternal` list, the plugin automatically keeps the **moost/wooks runtime** (`moost`, `@moostjs/*`, `@wooksjs/*`, `wooks`) bundled alongside your listed packages, so there is always a single runtime instance. This avoids a subtle production-only failure: if any `noExternal` package imports `@wooksjs/*` (e.g. `@aooth/*` and other `.as`-shipping libs do), it would otherwise pull in a second copy while externalized `moost` uses the first — splitting the event context so `useRequest()` / `useHeaders()` / `useAuthorization()` read `undefined`. If you would rather externalize the runtime instead, list it under `ssr.external` (e.g. `['@wooksjs/event-http', '@wooksjs/event-core', 'wooks', ...]`) and add those packages as direct dependencies — the plugin detects an externalized runtime and leaves your all-external setup intact.

The guard works in one direction only, and the runtime is not the only package that keeps module-level state — the `@atscript/*` family (`core`, `typescript`, `db` and its adapters, moost-db, the UI packages) relies on registries and class identity too. The mirror case is on you: a bundled shared package plus an external package that depends on it loads a second copy from `node_modules` and fails the same way — a lib calling wooks composables (`useRequest()`, `useHeaders()`, …) that wasn't in your `noExternal` list (or was put in `ssr.external`), or `@atscript/db-mysql` / `@atscript/db-sqlite` externalized while `@atscript/db` is bundled, where the adapter's `instanceof` check fails and it silently creates an empty table instead of the declared view. **A shared-state package is either entirely bundled or entirely external, together with everything that depends on it** — whatever `pnpm why @wooksjs/event-http` (or `pnpm why @atscript/db`) lists sits on the same side as the package itself. Never split.

After the SSR build the plugin checks for exactly that: it compares the packages inlined into `dist/server` with the bare imports left in it and warns when any externalized package (or one of its transitive dependencies) depends on a bundled watched package — `moost` / `@moostjs/*` / `@wooksjs/*` / `wooks` / `@atscript/*` by default — naming the package and the fix. `ssrExternalCheck: { packages: ['some-registry-lib', '@acme/', /^my-lib-/] }` watches more (exact name, scope prefix, `RegExp`); `ssrExternalCheck: false` silences it. The symptoms of a split are `TypeError: Cannot read properties of undefined (reading 'headers')` (or any header name) from inside a composable, and an empty table where a managed view was declared — production only. Source-level tests share one module graph and cannot see it: verify on the installed build. Full explanation and a manual verification recipe: [SSR Bundle Size](https://moost.org/webapp/vite#ssr-bundle-size).

**Dev server.** In `vite serve`, installed `moost` / `@moostjs/*` / `@wooksjs/*` are loaded natively by Node, so the app and any library importing them on its own (e.g. `@atscript/moost-db` resolving `MoostHttp` through DI) share one copy. Don't put the runtime in `ssr.noExternal` for dev, and list a linked workspace copy of it in `ssr.external`; the plugin warns at startup when a natively loaded package depends on a watched package Vite's SSR module runner inlines (same `ssrExternalCheck` option). Details: [Dev server: one runtime copy](https://moost.org/webapp/vite#dev-server-one-runtime-copy).

## SSR Local Fetch

When `ssrFetch` is enabled (default: `true`), the plugin patches `globalThis.fetch` so that local paths are routed in-process through Moost instead of making a real HTTP request. This is useful for SSR where server-side code fetches from its own API:

```ts
// During SSR rendering:
const res = await fetch('/api/hello/world')
// → Routed in-process to Moost, no TCP round-trip
```

If no Moost route matches, the call falls back to the original `fetch`. External URLs (e.g. `https://api.example.com`) always go through real HTTP.

Disable with `ssrFetch: false` when running behind Nitro or another framework that manages fetch routing itself.

## Hot Module Replacement

Both modes support full HMR for Moost controllers:

1. File change detected → Vite invalidates the module graph
2. Moost DI container is cleaned up (stale instances ejected and disposed, dependants cascade), and the `app.addDisposeHook()` functions of the replaced app run
3. The SSR entry is re-imported → Moost re-initializes with updated controllers
4. New requests use the updated code — no server restart needed

The plugin injects a `__VITE_ID` decorator on `@Injectable` and `@Controller` classes to track which file each class belongs to, enabling precise cleanup during hot reloads.

## Options

| Option             | Type                                             | Default                | Description                                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry`            | `string`                                         | —                      | Application entry file (required)                                                                                                                                                                                                                                                                                                                           |
| `port`             | `number`                                         | `3000`                 | Dev server port (backend mode only)                                                                                                                                                                                                                                                                                                                         |
| `host`             | `string`                                         | `'localhost'`          | Dev server host (backend mode only)                                                                                                                                                                                                                                                                                                                         |
| `outDir`           | `string`                                         | `'dist'`               | Build output directory (backend mode only)                                                                                                                                                                                                                                                                                                                  |
| `format`           | `'cjs' \| 'esm'`                                 | `'esm'`                | Output module format (backend mode only)                                                                                                                                                                                                                                                                                                                    |
| `sourcemap`        | `boolean`                                        | `true`                 | Generate source maps (both modes; in middleware mode applies to the `dist/server` SSR build)                                                                                                                                                                                                                                                                |
| `externals`        | `boolean \| object`                              | `true`                 | Configure external dependencies (backend mode only)                                                                                                                                                                                                                                                                                                         |
| `onEject`          | `function`                                       | —                      | Hook `(instance, dependency) => boolean`: `false` keeps an instance a hot reload would eject. `dependency` is a class or an `@Inject` key                                                                                                                                                                                                                   |
| `ssrFetch`         | `boolean`                                        | `true`                 | Enable local fetch interception for SSR                                                                                                                                                                                                                                                                                                                     |
| `middleware`       | `boolean`                                        | `false`                | Run Moost as Connect middleware (Vite serves frontend)                                                                                                                                                                                                                                                                                                      |
| `prefix`           | `string \| string[]`                             | —                      | API mount(s) for middleware mode: requests outside skip Moost, unmatched routes inside get Moost's `404`                                                                                                                                                                                                                                                    |
| `prefixFallthrough` | `boolean`                                        | `false`                | Let unmatched routes under `prefix` fall through to the frontend instead of Moost's `404`                                                                                                                                                                                                                                                                   |
| `ssrEntry`         | `string`                                         | —                      | Vue/React SSR entry module (e.g. `'/src/entry-server.ts'`)                                                                                                                                                                                                                                                                                                  |
| `ssrOutlet`        | `string`                                         | `'<!--ssr-outlet-->'`  | HTML placeholder for SSR-rendered content                                                                                                                                                                                                                                                                                                                   |
| `ssrState`         | `string`                                         | `'<!--ssr-state-->'`   | HTML placeholder for SSR state transfer script                                                                                                                                                                                                                                                                                                              |
| `ssrHead`          | `string`                                         | `'<!--ssr-head-->'`    | HTML placeholder for SSR-rendered `<head>` tags (place inside `<head>`)                                                                                                                                                                                                                                                                                     |
| `serverEntry`      | `string`                                         | —                      | Custom production server entry file (e.g. `'./server.ts'`)                                                                                                                                                                                                                                                                                                  |
| `ssrExternal`      | `string[]`                                       | —                      | Packages to keep external in the SSR build (middleware mode, `vite build` only). Concatenated with `cfg.ssr.external`. See [SSR Bundle Size](#ssr-bundle-size).                                                                                                                                                                                             |
| `precompress`      | `boolean \| object`                              | `true`                 | Middleware mode: write `.br`/`.gz` copies of compressible client files after `vite build`; the generated server negotiates them. See [Compression and Caching](#compression-and-caching).                                                                                                                                                                   |
| `cacheControl`     | `boolean \| object`                              | `true`                 | Middleware mode: `Cache-Control` policy of the generated server (`immutable` hashed assets, `no-cache` for other files and HTML). See [Compression and Caching](#compression-and-caching).                                                                                                                                                                  |
| `ssrExternalCheck` | `boolean \| { packages?: (string \| RegExp)[] }` | `true`                 | Warn after the middleware-mode SSR build when an externalized package depends on a bundled shared-state package (`moost`, `@moostjs/*`, `wooks`, `@wooksjs/*`, `@prostojs/infact`/`mate`, `@atscript/*`), and at dev-server startup when one depends on a package the SSR runner inlines; `packages` watches more. See [SSR Bundle Size](#ssr-bundle-size). |

Options marked "backend mode only" are ignored when `middleware: true` — the user's `vite.config.ts` controls build/server configuration in middleware mode.

## License

MIT
