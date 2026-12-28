# Vite Plugin — @moostjs/vite

Dev plugin + production build orchestration for Moost apps on Vite: HMR, adapter detection, decorator transforms, and a generated prod server. One project shape runs as a backend API, an API-behind-frontend middleware app, SSR, or SPA.

- [Setup & modes](#setup--modes)
- [Backend mode](#backend-mode)
- [Middleware mode](#middleware-mode)
- [SSR / SPA mode](#ssr--spa-mode)
- [Production server](#production-server)
- [Reload open pages after a deploy](#reload-open-pages-after-a-deploy)
- [Custom server entry](#custom-server-entry)
- [SSR externalization & single-instance guard](#ssr-externalization--single-instance-guard)
- [Options](#options)
- [Key imports](#key-imports)
- [Gotchas](#gotchas)

## Setup & modes

```bash
npm create moost@latest [name] -- --http   # backend API
npm create moost@latest [name] -- --ssr     # Vue + Moost fullstack (SSR/SPA)
npm install @moostjs/vite --save-dev         # add to existing project
```

| Mode              | Config                       | Build output                                                                 |
| ----------------- | ---------------------------- | ---------------------------------------------------------------------------- |
| Backend (default) | `moostVite({ entry })`       | Moost is the server; single `dist/` bundle                                   |
| Middleware        | `+ middleware: true, prefix` | Vite serves frontend, Moost serves `prefix/*`; `dist/client` + `dist/server` |
| SSR               | middleware `+ ssrEntry`      | adds server-side render; forces `appType: 'custom'`                          |
| SPA               | middleware, no `ssrEntry`    | static + API, client renders; prod server still generated                    |

## Backend mode

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { moostVite } from '@moostjs/vite'

export default defineConfig({
  plugins: [moostVite({ entry: './src/main.ts' })],
})
```

`entry` is a standard Moost app that calls `.listen()`. In dev the plugin patches `MoostHttp.listen()` so Vite owns the server. `vite dev` to run, `vite build` for prod. Build target defaults to `node20` (fixed floor = Vite 8's minimum Node; same output on any build machine); `build.target` overrides.

## Middleware mode

```ts
moostVite({ entry: '/src/api/main.ts', middleware: true, prefix: '/api' })
```

Moost handles requests matching `prefix`; everything else falls through to Vite (frontend, static, HMR). `prefix` is a single mount or a list (`['/api', '/.well-known']`), each entry normalized to leading-slash / no-trailing-slash, identical in dev and the built prod server. A mount is an API: requests outside every mount skip Moost (fast path); an unmatched route INSIDE a mount gets Moost's own `404` JSON (global interceptors run), never the SPA shell / SSR page — except a static file: an unmatched GET/HEAD naming a file (dev: in `publicDir`; prod: in the client build, no SPA fallback) is served first, so `public/.well-known/*` under a `'/.well-known'` mount works — `prefixFallthrough: true` lets unmatched routes under a mount fall through to the frontend instead. Omitting `prefix` routes every request through Moost first with unmatched routes falling through to the frontend — same contract in dev and prod. `HEAD` on a path with a `@Get` route → Moost's 404 (as without vite), never the page/file, with or without `prefix`.

## SSR / SPA mode

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  ssrEntry: '/src/entry-server.ts', // omit for SPA
})
```

`vite build` emits three bundles in one pass: **client** (`dist/client/`), **ssr** render fn (`dist/server/ssr/`), **server** (`dist/server/server.js`). With [SSR local fetch](event-http.md) (default), `fetch('/api/...')` during SSR calls Moost in-process — no loopback — and carries the page viewer's identity (`ssrFetchForwarding`, see [Options](#options)). SSR vs SPA differ only by the presence of `ssrEntry`.

### Render contract

`entry-server.ts` exports `render(url, ctx?)` returning `TSSRRenderResult` (types from `@moostjs/vite/server`) — `{ html, state?, head?, status?, headers?, nonce?, modules? }`; only `html` required. `ctx` (`TSSRRenderContext`; optional — a `render(url)` entry works too) describes the incoming page request: `ctx.headers` (raw request headers — locale, geo, A/B cookies), `ctx.method` (`GET` or `HEAD` — a HEAD renders the page, answers its status + headers without the body), `ctx.req` (raw `IncomingMessage` escape hatch). Do NOT thread `ctx` headers into SSR fetches for auth — identity forwarding is automatic (see `ssrFetchForwarding` in [Options](#options)). Each field maps to a substitution or response step (every marker is a plain string-replace — a marker missing from `index.html` is a silent no-op):

| Field     | Effect                                                                                                                                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `html`    | replaces `ssrOutlet` marker (`<!--ssr-outlet-->`) in `<body>`                                                                                                                                                        |
| `state`   | wrapped as `<script>window.__SSR_STATE__=…</script>` at `ssrState` marker; every `<` is escaped by the server → pass plain `JSON.stringify(state)`, no own XSS escaping |
| `head`    | inserted verbatim at `ssrHead` marker (`<!--ssr-head-->`) — put the marker in `<head>` for per-page `<title>`/meta/canonical/OG/JSON-LD SEO; pass a head-manager string (e.g. unhead `renderSSRHead(head).headTags`) |
| `status`  | `res.statusCode` (default `200`) — return `404` for an unknown slug (real 404 beats soft-404 for crawlers/CDNs), `301` for a redirect                                                                                |
| `headers` | extra response headers (`cache-control`; or `location` with `status: 301`) — applied **after** the default `Content-Type: text/html` and the plugin's `headers` option, so a render can override both                |
| `nonce`   | per-response CSP nonce, base64/base64url chars only (else the render fails → 500, value never emitted). Put on the `__SSR_STATE__` script + replaces Vite's `html.cspNonce` placeholder (`nonce="…"` attrs, `<meta property="csp-nonce">`) in the template, dev and prod. Send the matching CSP in `headers`; add the nonce to your own inline `head` tags (JSON-LD needs none). Set `html.cspNonce` in the Vite config itself (a value added by another plugin is not baked into the prod server). No render nonce (also the SPA shell, other static HTML) → the placeholder ships unchanged — NEVER put the placeholder in a CSP header. |
| `modules` | ids of the modules rendered — Vue: `return { html, head, modules: ctx.modules }` (`ctx` = the SSR context passed to `renderToString(app, ctx)`). Prod server looks them up in the map the build writes (`dist/client/.vite/moost-chunk-links.json`) and inserts what Vite loads for their lazy chunks — `<link rel="modulepreload">` per chunk and the chunks it imports, `<link rel="stylesheet">` for their CSS (shared-chunk CSS included; never `?url` assets) — right before `</head>` (wherever `ssrHead` sits), skipping files `index.html` links, deduped, with the render's `nonce`; Vite does not re-add them when the chunk loads. Without it, `import()`/`defineAsyncComponent` components and lazy routes paint UNSTYLED server markup first (flash + layout shift). Ignored in dev. |

Render errors: a throw/rejection → logged, plain-text `500 Internal Server Error`, `Cache-Control: no-store`, message never sent (dev: text = the message), page headers dropped. Own error page → try/catch around the WHOLE `render()` body and return `{ status: 500, html, headers: { 'cache-control': 'no-store' } }`; keep that `html` static (re-rendering the app may fail again).

## Production server

```bash
node dist/server/server.js
```

Auto-generated. Serves static assets (`sirv`) + API routes (Moost) + SSR render or SPA fallback. The Moost `entry` is built to `dist/server/<entry-basename>.js` (e.g. `main.js`) and imported by the server at runtime — no hand-authored Node wrapper needed. The listening server belongs to the app: `app.dispose()` (→ `app.disposeOnSignals()` in the entry) closes it and lets running requests finish before the dispose hooks.

WebSockets: an HTTP-integrated adapter (`new MoostWs({ httpApp: http })`) works in dev (backend + middleware mode) and in the generated server with no config; every upgrade goes to the app — `prefix` does not apply. Dev: Vite keeps its HMR socket and `server.proxy` WebSockets; a reload closes open connections → clients must reconnect (`@wooksjs/ws-client` with `reconnect`).

## Compression & caching (generated prod server)

Middleware mode, both ON by default.

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `precompress` (plugin): post-`buildApp` hook writes `<file>.br` (brotli 11) + `<file>.gz` (gzip 9) for compressible files in the client outDir (js/mjs/cjs, css, html, svg, json, webmanifest, txt, xml, wasm, ico, ttf, otf — NOT `.map`), ≥ `threshold` (1024 B), only when smaller; `public/` copies included; dot dirs skipped; existing `.br`/`.gz` at least as new as the file (other plugins) left alone, older (stale) ones replaced. Options `{ brotli, gzip, threshold, include: RegExp }`; `false` disables (server then doesn't look for variants). |
| 2   | Server negotiates variants via sirv (`Accept-Encoding`; br before gzip) → `Content-Encoding` + `Vary: Accept-Encoding`. SPA fallback page served precompressed too. SSR root `index.html` is a template → not precompressed.                                                                                                                                                                                                                                                                                                                                    |
| 3   | `cacheControl` (plugin, baked; `createSSRServer({ cacheControl })` merges over it at runtime): `/<build.assetsDir>/…` → `public, max-age=31536000, immutable`; other static files → `no-cache` + weak `ETag` → `304`; SPA fallback + SSR pages → `no-cache`. Fields `{ assets, assetsDir, files, html }` (value or `false`); `assetsDir: ''` → nothing immutable; user `Vary` tokens kept (`Accept-Encoding` appended); `false` → no Cache-Control.                                                                                                             |
| 4   | Never overrides an existing `Cache-Control` (user middleware, app, SSR `render()` `headers`) → set per-page SSR caching via `render()` `headers`.                                                                                                                                                                                                                                                                                                                                                                                                               |
| 5   | Unhashed files in `public/assets/` get `immutable` → keep them elsewhere or change `cacheControl.assets`/`assetsDir`.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 6   | `/index.html` (and `.br`/`.gz`) never served raw: routed to the SPA fallback / SSR render (render gets url `/index.html`, same as dev).                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 7   | Dynamic bodies are NOT compressed by this. API → `new MoostHttp({ compression: true })` + `@Compress()`/`@Compress(false)` in the app (see [http-response.md](http-response.md#response-compression)). SSR HTML (sent by the generated server, outside the app) → `app.use(compression())` in a custom server entry (skips already-encoded static/API responses, but DOES compress `@Compress(false)` API responses — skip the API prefix if that matters).                                                                        |
| 8   | Custom `builder.buildApp` still gets precompression (plugin `buildApp` hook, `order: 'post'`) as long as it builds the client env.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 9   | `createSSRServer({ precompressed })` (`boolean \| { brotli, gzip }`) toggles variant serving at runtime; prod only (dev ignores both options).                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Reload open pages after a deploy

Open tabs (iOS Home Screen apps above all) resume from memory on the old release; after a deploy its lazy chunks are gone → navigation fails (`vite:preloadError`). A chunk that failed once while offline stays failed too. Use `watchBuild()` from `@moostjs/vite/client` in the browser entry (SPA and SSR) instead of hand-writing a version check:

```ts
// src/entry-client.ts
import { watchBuild } from '@moostjs/vite/client'

let reloadOnNavigation: (() => boolean) | undefined
watchBuild({
  onNewBuild(reload) {
    if (hasUnsavedChanges()) reloadOnNavigation = reload // app-defined check
    else reload()
  },
})
router.afterEach(() => {
  reloadOnNavigation?.()
})
```

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Middleware-mode `vite build` (SPA + SSR) stamps the client build: `<meta name="moost-build" content="<id>" data-url="<base>moost-build.json">` in the HTML + `dist/client/moost-build.json` (`{ "id" }`). Absolute `base` (CDN) → `data-url` is the same-origin `/moost-build.json`. Id = content hash of the client output: same sources → same id (unchanged redeploy reloads nothing). `public/`-only changes do NOT change it. No option, nothing to configure. |
| 2   | `vite serve`, backend mode, SSR render, page not built by the plugin, or a `content` that is not 12 lowercase hex → no build id → `watchBuild()` is a no-op (never throws). Returns `stop()` either way. Test the flow on a production build. |
| 3   | Checks on `visibilitychange` (to visible), `pageshow` with `persisted` (bfcache restore) and `online`, at most once per `interval` (default `60000` ms, counted from page load; a clock set back counts as due); fetch uses `cache: 'no-store'` + a 10 s timeout. Failed checks ignored; a network error doesn't consume the interval and is retried once after 5 s while visible. |
| 4   | `onNewBuild(reload, { current, latest })` fires once per new id (again after a rollback to the page's own id). A throwing callback goes to `reportError()`, watching continues. The app decides when: call `reload()` now or keep it (next route change). Never call `location.reload()` yourself for this — you lose the loop guard (an automatic reload can loop on a broken deploy). |
| 5   | `reload()` → `true` + reload (also `true` while the page is already reloading), or `false` and nothing when the tab reloaded < 1 min ago (sessionStorage guard) or sessionStorage is unavailable.                                                                                                                                                                                                                                          |
| 6   | `vite:preloadError` (lazy chunk gone after a deploy, or connection lost: browsers never re-request a failed `import()`) → asks the server for `moost-build.json`; an OK answer → refetches the linked chunk files (WebKit keeps failed ones over a reload) and reloads under the same guard; no answer → no reload, the page stays usable, the next failure tries again. Never `preventDefault()`: the `import()` rejects in the app (`router.onError` → show "no connection"). `reloadOnPreloadError: false` to handle it yourself. |
| 7   | Generated server sends `moost-build.json` with `Cache-Control: no-store` regardless of `cacheControl.files` (a fixed-size file: a weak ETag can repeat across deploys → stale 304). `cacheControl: false` → no header at all; a user middleware's `Cache-Control` still wins — don't cache it there, nor in a CDN. |
| 8   | Served at the client root, URL under Vite `base`. A Moost catch-all route without `prefix` shadows `/moost-build.json` → no new build is ever seen.                                                                                                                                                                                                                                      |
| 9   | "Check for updates" button → `checkBuild()` (same module): fetches now (no interval), resolves `{ current, latest }` (equal = up to date) or `null` = unknown (no build id on the page, network error / 10 s timeout / error status / no id in the answer); never rejects, never reloads, does not call `onNewBuild`. A user-initiated check may `location.reload()` directly (a click cannot loop). Do NOT fetch `/` and parse the meta yourself. |

## Response headers (`headers` option)

Fixed at config load: `vite build` bakes the set into the prod server, so `process.env` read in `vite.config.ts` is the BUILD machine's; no function form. Runtime-dependent headers (HSTS only when deployed, CDN origin) → custom `serverEntry` with `createSSRServer({ headers: runtimeHeaders() })`, same entry in dev via `tsx server.ts`. Middleware mode only (backend mode: ignored with a startup warning — Moost answers every request there, use `new MoostHttp({ defaultHeaders })`): `moostVite({ headers: { 'x-frame-options': 'DENY', … } })` sets them FIRST on every response the server sends — Moost routes, SSR pages, SPA shell, static files — in dev (plain `vite` and `createSSRServer`) and the generated prod server. Anything more specific replaces them: a `use()` middleware, a route's headers, the render's `headers`; a `Cache-Control` here replaces the built-in cache policy. `createSSRServer({ headers })` replaces the whole set. Invalid names/values throw at startup (naming the header). A `Vary` among them is kept (`Accept-Encoding` added for compressed files, 304 too). Dev: Vite's request checks (malformed request, host validation, CORS) run first — a CORS preflight Vite answers does not carry them. Use this (not the adapter's `defaultHeaders`, which reach Moost routes only) for security headers on HTML documents. `securityHeaders()` (from `@moostjs/event-http`) has a default CSP `default-src 'self'` that blocks the inline SSR state script → `securityHeaders({ contentSecurityPolicy: false })` + a per-page CSP with `nonce` from `render()`.

## Custom server entry

For custom middleware (compression of SSR responses, auth, logging):

```ts
// server.ts
import { createSSRServer } from '@moostjs/vite/server'
const app = await createSSRServer()
// app.use(compression()) // SSR HTML; static precompressed, API via MoostHttp({ compression })
await app.listen()
```

```ts
moostVite({ entry: '/src/main.ts', middleware: true, prefix: '/api', serverEntry: './server.ts' })
```

`createSSRServer` handles dev/prod automatically. Optional `TSSRServerOptions` override what the plugin configured: `entry`, `ssrEntry`, `prefix`, `prefixFallthrough`, `port`, `host`, `clientDir`, `ssrOutlet`, `ssrState`, `ssrHead`, `ssrFetchForwarding`, `headers`, `precompressed`, `cacheControl` (prod falls back to build-time baked values). `ssrEntry` acts in dev only, `entry` in prod only (warned when it differs from the plugin's in the other mode); `clientDir`, `precompressed`, `cacheControl` are prod-only. The returned `TSSRServer` exposes `use(middleware)` (Connect-style `(req, res, next)`; runs after `headers` and before Moost routes, static files and the SSR/SPA page — in dev also before Vite's module/file serving, after only Vite's request checks/host validation/CORS; a middleware that answers ends the request; `next(err)`, a throw or a rejected promise before `next()` fails the request: prod → `err.status ?? err.statusCode` (400–599, else 500), empty body, logged; dev → Vite's error page; 4-arg `(err, req, res, next)` error middleware NOT supported — `use()` throws) and `listen(port?, host?)`. `listen` resolves with the bound `net.Server` (`close()`/`address()`) and REJECTS on bind errors (`EADDRINUSE`/`EACCES`/bad host). Prod bind: port = `listen` arg → `port` → `PORT` → 3000; host = `listen` arg → `host` → `HOST` → all interfaces (`HOST=127.0.0.1` works with the generated server too). Dev: Vite's `server.port`/`server.host` apply; passed port/host only warn. `serverEntry` is used only during `vite build`. `createSSRServer({ entry: () => import('./src/main') })` is an escape hatch that bundles the entry via the function instead of the baked define.

## SSR externalization & single-instance guard

The moost/wooks runtime relies on per-module `Symbol` slot keys (`cached()`/`key()`); the `@atscript/*` family (`core`, `typescript`, `db` + adapters, moost-db, UI) relies on registries and class identity (`instanceof`). Two copies of any such shared-state pkg = split state = `undefined` reads / failed `instanceof`, prod only. **Rule: a shared-state package is either entirely bundled or entirely external, together with everything that depends on it.** Invariants:

1. **Default build = `ssr.noExternal: true`** — every dep is bundled → single instance. Dev (`vite serve`) keeps a selective allowlist (Vite's ESM-only SSR runner can't eval CJS-only deps like `@vue/server-renderer`).
2. **Explicit `ssr.noExternal` list** (e.g. to bundle `.as`-shipping packages like `@aooth/*` / `@atscript/*` for `unplugin-atscript`) externalizes everything _not_ listed.
3. **Single-instance guard** — when you set an explicit `noExternal` list at build time, the plugin auto-force-bundles `moost`, `@moostjs/*`, `@wooksjs/*`, `wooks` alongside your list, so the runtime stays one instance and `useRequest()` / `useHeaders()` / `useAuthorization()` keep working in prod.
4. **Don't externalize the runtime piecemeal.** A bundled listed package importing `@wooksjs/*` while `moost` stays external is the split. If you must externalize, externalize the **whole** runtime (`@wooksjs/event-http`, `@wooksjs/event-core`, `wooks`, …) **and** add every one `dist/server` imports as direct deps (`@wooksjs/event-wf` too with workflows, at the version `@moostjs/event-wf` uses; under pnpm an external resolves only from the app's `node_modules`) — the guard detects an externalized runtime (any match in `ssr.external` / `ssrExternal`) and backs off.
5. **Shrink `dist/server/`** by externalizing stable single-canonical-build libs only: `ssr.external` / `ssrExternal: ['vue', 'vue-router', '@vue/server-renderer']`. Never externalize Symbol-slot-key packages (moost, wooks) or anything not reliably pnpm-hoisted.
6. **The guard is one-directional — consumers are on you.** With a shared-state pkg bundled (default, or guard under an explicit list), any dep left external that _depends on_ it loads its own copy from `node_modules` → split. Two shapes: (a) a lib that merely calls `useRequest()`/`useHeaders()` left unlisted/`ssr.external` while the runtime is bundled; (b) `@atscript/db` bundled (the default) + `@atscript/db-mysql` / `@atscript/db-sqlite` in `ssr.external` — the adapter's `instanceof AtscriptDbView` runs against the class from ITS copy, fails for a view defined through the bundled copy, and it silently creates an **empty physical table** where the managed view was declared (reads return nothing, no error). Rule: whatever `pnpm why @wooksjs/event-http` / `pnpm why moost` / `pnpm why @atscript/db` lists must sit on the same side as the pkg itself — in `noExternal` when bundled, external when the whole family is external. Never mix. `ssr.external` on such a lib under the bundle-everything default is the same bug.
7. **Build-time check.** Post-SSR-build the plugin diffs both sides of the output: chunk `moduleIds` under `node_modules` (incl. pnpm store paths) = the bundled pkgs, bare imports left = the externals (dep trees walked). External (or transitive dep of one) depending on a **bundled** watched pkg ⇒ `[moost-vite] These externalized packages depend on packages that are bundled into dist/server…` naming pkg, the `(bundled)` dep and the fix. Watched by default: `moost`, `@moostjs/*`, `wooks`, `@wooksjs/*`, `@prostojs/infact`, `@prostojs/mate`, `@atscript/*`; `ssrExternalCheck: { packages: ['some-registry-lib', '@acme/', /^my-lib-/] }` (exact name / scope prefix / RegExp) watches more, `false` silences. NOT skipped when you externalize the runtime yourself — the check reads what was actually bundled. Treat the warning as a build failure. Manual check: `grep -rhoE 'from *"[^"./][^"]*"' dist/server --include='*.js' | sort -u` — anything listed that depends on a bundled shared-state pkg is a split.
8. **Symptom → diagnosis.** `TypeError: Cannot read properties of undefined (reading 'headers')` (or any header name) from inside a wooks composable, prod only, `vite serve` fine ⇒ duplicated runtime. Silent variant: an adapter created an empty table where a managed view was declared / reads return nothing ⇒ duplicated `@atscript/db`. Fix externalization, not the code. Source-level tests share ONE module graph and can never see an identity split: validate the packed artifact — install the build with prod deps from the same lockfile (`pnpm install --prod --frozen-lockfile` in a copy, or `pnpm pack` + install), run the emitted server, hit one route per adapter.
9. **Dev server = one runtime copy (Node's).** In `vite serve` the SSR module runner evaluates app code + inlined deps; externalized deps load natively in Node. Installed `moost`/`@moostjs/*`/`@wooksjs/*` are dev-external by default → app and natively loaded libs (`@atscript/moost-db` calling `useControllerContext().instantiate(MoostHttp)`, auth libs calling `useRequest()`) share ONE copy (no `ssr` config needed). Splits only by config: runtime in dev `ssr.noExternal` (or `noExternal: true`) — keep such lists build-only (`command === 'build'`); or a linked workspace copy (Vite inlines packages outside `node_modules`) — add it to `ssr.external`. Startup warning `[moost-vite] These packages are loaded natively by Node in dev, but depend on packages Vite's SSR module runner evaluates its own copy of…` names the consumer + `(inlined)` dep (same `ssrExternalCheck` switch/watched set; walks `dependencies`/peer/optional, not `devDependencies` — build plugins like `unplugin-atscript` are never reported).

## Options

| Option                                      | Type                                             | Default                                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry`                                     | `string`                                         | —                                                            | required; Moost app entry. `/src/...` (root-rel) or `./src/...`                                                                                                                                                                                                                                                                                                                       |
| `middleware`                                | `boolean`                                        | `false`                                                      | run Moost as Connect middleware behind Vite                                                                                                                                                                                                                                                                                                                                           |
| `prefix`                                    | `string \| string[]` | —                                     | API mount(s) for middleware mode: outside every mount → fast-path skip; unmatched inside → Moost `404` JSON (not the SPA shell); omitted → all requests enter Moost first, unmatched fall through (dev and prod alike) |
| `prefixFallthrough`                         | `boolean` | `false`                               | unmatched routes under `prefix` fall through to the frontend instead of Moost's `404` |
| `ssrEntry`                                  | `string`                                         | —                                                            | Vue/React SSR entry (e.g. `/src/entry-server.ts`)                                                                                                                                                                                                                                                                                                                                     |
| `ssrOutlet` / `ssrState` / `ssrHead`        | `string`                                         | `<!--ssr-outlet-->` / `<!--ssr-state-->` / `<!--ssr-head-->` | HTML placeholders (put the `ssrHead` marker in `<head>`; see [Render contract](#render-contract))                                                                                                                                                                                                                                                                                     |
| `serverEntry`                               | `string`                                         | —                                                            | custom prod server entry; auto-generated when omitted                                                                                                                                                                                                                                                                                                                                 |
| `ssrExternal`                               | `string[]`                                       | —                                                            | packages to keep external in middleware SSR build (≡ `ssr.external`)                                                                                                                                                                                                                                                                                                                  |
| `ssrExternalCheck`                          | `boolean \| { packages?: (string \| RegExp)[] }` | `true`                                                       | warn post-build when an externalized pkg depends on a **bundled** shared-state pkg, and at dev-server startup for an **inlined** one (invariant 9); watched: `moost`, `@moostjs/*`, `wooks`, `@wooksjs/*`, `@prostojs/infact`/`mate`, `@atscript/*`; `packages` adds names / `'@acme/'` prefixes / RegExps (invariant 7)                      |
| `preload`                                   | `string[]`                                       | —                                                            | middleware mode, `vite build`, SPA only (throws with `ssrEntry`): files a small client entry loads with `import()` (`['/src/app.ts']`) → `index.html` gets `modulepreload` links for the chunk + its static imports and `preload as=style` for their CSS (applied by `import()`); unknown file → build error |
| `precompress`                               | `boolean \| object`                              | `true`                                                       | middleware mode: `.br`/`.gz` copies of client files after build (`{ brotli?, gzip?, threshold?, include? }`); see [Compression & caching](#compression--caching-generated-prod-server)                                                                                                                                                                                |
| `cacheControl`                              | `boolean \| object`                              | `true`                                                       | middleware mode: generated server's `Cache-Control` policy (`{ assets?, assetsDir?, files?, html? }`); see [Compression & caching](#compression--caching-generated-prod-server)                                                                                                                                                                                       |
| `headers`                                   | `Record<string, string>`                         | —                                                            | middleware mode: headers set first on every response (routes, SSR pages, SPA shell, static), dev + prod; see [Response headers](#response-headers-headers-option) |
| `ssrFetch`                                  | `boolean`                                        | `true`                                                       | in-process `fetch('/api/...')` during SSR, in dev and the built prod server                                                                                                                                                                                                                                                                                                                                            |
| `ssrFetchForwarding`                        | `boolean`                                        | `true`                                                       | run each SSR render inside an HTTP context seeded from the page request: SSR self-calls inherit viewer identity headers ([forwarding rules](event-http.md#local-fetch--ssr)) and their `Set-Cookie` reaches the page response; `false` → anonymous self-calls |
| `sourcemap`                                 | `boolean`                                        | `true`                                                       | both modes; in middleware mode controls the `dist/server` SSR build sourcemaps                                                                                                                                                                                                                                                                                                        |
| `port`/`host`/`outDir`/`format`/`externals` | —                                                | —                                                            | **backend mode only**; middleware mode uses `vite.config`                                                                                                                                                                                                                                                                                                                             |
| `onEject`                                   | `function`                                       | —                                                            | veto hook per HMR ejection candidate `(instance, dependency)`, `dependency` = the ctor param's class, or its `@Inject` key (string \| symbol) when not typed with a class; ejection only when absent or returning `true` — return `false` to keep the instance (kept ⇒ not ejected and not disposed)                                                                                                                                                                                                |

## Installable app (PWA)

`moostVite({ entry, middleware: true, prefix: '/api', pwa: { name: 'My Shop', themeColor: '#1f6feb', icons: ['icons/192.png', 'icons/512.png'] } })`. No client code, no server change. New project: `npm create moost@latest my-shop -- --pwa`.

| # | Rule |
| --- | --- |
| 1 | Needs `middleware: true` + `prefix`; an error with `ssrEntry` (SPA only). `base` must start with `/`. |
| 2 | `icons`: files in `public/`, square PNG 192 and 512 required (size read from the file), SVG extra, `{ src, maskable: true }` extra (does not count for the two). Missing or wrong → the build fails with the reason. |
| 3 | The build writes `manifest.webmanifest`, `sw.js`, `moost-pwa.js` (registers the worker) and the head tags; own `theme-color` / `apple-touch-icon` tags in `index.html` win. More manifest fields: `manifest: { lang, shortcuts }`. |
| 4 | Kept on the device: all files of the client build with `public`; a file over 2 MB that is no script or style, and everything below `prefix` and `online`, comes from the server. A kept file changes with a build only: no `config.json` edited on the server. **No data**: requests below `prefix` and non-GET requests never touch the worker, they fail offline as without it. |
| 5 | Every navigation is answered with the app. A URL the browser opens that the SERVER must answer outside `prefix` (download, OAuth callback, mail link) → `online: ['/invoices', '/login/callback']` (covers everything below). |
| 6 | New deploy: loaded in the background, used from the next start or reload; open pages keep the files of their own version. `watchBuild()` / `checkBuild()` report a new build only when it is on the device, so `reload()` shows it. |
| 7 | `onInstallable((install) => …)` from `@moostjs/vite/client`: own install button (Chrome, Edge). `install()` opens the browser's question, resolves `true` when accepted, works once: hide the button after the click. Returns `stop()`. Never called in Safari / Firefox or when installed. |
| 8 | Removing: deleting the option leaves the old app on devices. Deploy `pwa: { remove: true }` and keep it (allowed with `ssrEntry` too). A rollback to a release from before `pwa` needs `remove` as well. |
| 9 | Notifications: `worker: 'src/notifications.ts'` puts the app's own part into the same `sw.js` (TS, may import TS and packages; config plugins do not run for it: no `.vue`, no `.as`). It listens to `push` / `notificationclick`, never to `install` / `activate` / `fetch`. First lines: `/// <reference lib="webworker" />` and `declare const self: ServiceWorkerGlobalScope` (a module: needs an import or `export {}`). In the page `await navigator.serviceWorker.ready`, then `pushManager.subscribe()`: do not register `sw.js` yourself. An own `public/sw.js` moves into this file, subscriptions stay. |
| 10 | `index.html` that the server changes per user: send a neutral one when `Sec-Fetch-Mode` is `cors` (the request of the worker), as one page is kept for everybody. |
| 11 | Public pages: `start: 'manual'` loads nothing onto the device before `startPwa()` of `@moostjs/vite/client`; call it at each start with a signed-in user. |
| 12 | The app opens without the server, so its first request can fail: show "You are offline" with "Try again", not the sign-in form. |
| 13 | Dev (`vite`): off (with `worker` only the app's part runs), and a worker of an earlier build on the same port is removed. Test with `vite build` + `node dist/server/server.js`; other hosts than `localhost` need HTTPS. |

## Key imports

```ts
import { moostVite } from '@moostjs/vite' // vite.config.ts plugin
import { createSSRServer } from '@moostjs/vite/server' // custom dev/prod server entry
import { watchBuild, checkBuild, onInstallable } from '@moostjs/vite/client' // browser entry: notice a newer deploy, reload when the app decides; check on demand; install button (PWA)
import type { TWatchBuildOptions, TNewBuildInfo } from '@moostjs/vite/client'
import type { TCacheControlOptions, TPrecompressOptions } from '@moostjs/vite' // plugin option shapes
import type { TSSRRender, TSSRRenderContext, TSSRRenderResult } from '@moostjs/vite/server' // render(url, ctx?) contract
```

## Gotchas

- `vitest` can use the app's `vite.config`: under Vitest the plugin does not boot the entry — a test creates its own app (`http.request()`).
- `NODE_ENV=development` in a `.env` file (often kept there for local server runs) also makes `vite build` a **development** build (`import.meta.env.DEV` true, Vue dev runtime); the plugin warns after the build ("`vite build` made a development build"). Build with `NODE_ENV=production` in the environment or keep `NODE_ENV` out of `.env` files.
- Middleware mode emits the Moost `entry` as `dist/server/<name>.js`; if the basename is `server` it's keyed `moost-entry` to avoid the reserved server-entry key.
- Under an explicit `noExternal` list, **never** externalize `@wooksjs/*` / `moost` piecemeal — the guard force-bundles them; a partial external split makes `useRequest()` etc. read `undefined` in prod only (dev keeps the runtime external — Node's one copy — so it passes locally; invariant 9). The inverse split (bundled shared pkg, external lib depending on it) is NOT guarded — invariant 6; the build warns (invariant 7).
- The guard covers moost/wooks only. `@atscript/*` is watched by the check but never force-bundled: `ssr.external: ['@atscript/db-mysql']` (a common "keep the native driver out of the bundle" move) while `@atscript/db` stays bundled splits class identity — the adapter creates an **empty table instead of the view** and reads return nothing, with no error anywhere. Externalize the whole family (`@atscript/db` too, added as a direct dep) or nothing.
- `create-moost`'s SSR template ships **no `ssr` block** on purpose (bundle-everything). To externalize a native driver, add `ssr.external` alone — don't introduce a `noExternal` list for that; a list flips every unlisted dep to external.
- `serverEntry` is build-only. For custom middleware in dev, run `tsx server.ts` instead of `vite` (`use()` middlewares run ahead of Vite's own in dev).
- `ssrEntry` forces `appType: 'custom'` (Vite stops serving HTML; the plugin's SSR fallback takes over).
- SEO head tags need the `<!--ssr-head-->` marker **inside `<head>`** of `index.html`; without it `render().head` is silently dropped (string-replace no-op, no error).
- Backend mode: packages named in Vite's `ssr.noExternal` are bundled although they are in `dependencies` (needed for packages shipping `.as` files); `ssr: { noExternal: true }` → one file with everything.
- Backend-mode-only options (`port`, `host`, `outDir`, `format`, `externals`) are ignored in middleware mode — but `sourcemap` is NOT backend-only: in middleware mode it sets the `dist/server` SSR build's sourcemaps (default `true`).
- HMR is scoped to the **Moost entry graph** (any file type the server imports, not just `.ts`): an entry-graph edit ejects the affected DI instances + Wooks router/Mate caches (tracked via `__vite_id` decorators) and re-imports the entry, re-initializing the whole app on the next request — one mechanism for controllers, data-models and providers alike. No restart.
- Every instance the HMR eject removes is **disposed** before the entry re-imports: its [`@MoostDispose`](core.md#app-dispose-moostdispose) hooks (or `Symbol.asyncDispose`/`Symbol.dispose`) and the replaced app's `addDisposeHook()` functions are awaited, in one `priority` order, so the replacement never races the old one for the same connection/consumer/handle. A throwing hook logs a warning and the reload continues. An instance kept by an `onEject` veto is NOT disposed (it stays live and in use). Holds across repeated reloads (exactly ONE runtime stays live — timers/consumers do not accumulate) and after a **partially failed boot**: instances that boot constructed before it threw stay in the registry and are disposed by the next reload, before the healthy boot builds their replacements.
- What a reload REBUILDS (ejects + disposes): instances of edited modules (or modules importing an edited file); every singleton with `Moost` or an adapter (`MoostHttp`…) as a ctor param; every singleton with an `@Inject(key)` ctor param (a reload brings a new provide registry — the injected value is from the old boot; consumers of a shared key need no link to each other); every singleton depending on one of those, at ANY depth (`Moost → Database → Repository → Worker` rebuilds all four). Everything else is KEPT — same instance, not disposed, and (if a registered controller) its `@MoostInit` re-runs for the new app. Per-boot owner (connection, consumer, cache) → give it `constructor(app: Moost)` + `@MoostDispose`; process-lifetime singleton (telemetry) → keep Moost/adapters/rebuilt classes out of its ctor and make its init idempotent. Dependency-based ejection reads `design:paramtypes`: a ctor param typed via `import type`/interface is invisible → its consumer is wrongly kept; import injected classes as values.
- Class-level `@Provide` factories re-run after every reload, so every instance built for the new app gets the new value; write factories to read current state at call time (`() => currentSpace().get(Model)`), never capture it.
- A resource accumulating one copy per dev reload (file descriptors piling up until `SQLITE_BUSY`, two consumers in one group, duplicate timers) means its owner has no `@MoostDispose` / `addDisposeHook` hook — process signals never fire on HMR, so `process.on('SIGTERM')` cleanup is dead code in dev. For the production side use `app.disposeOnSignals()` — a hand-written `process.once` in the entry stacks one listener per dev reload (the entry re-executes), so Ctrl-C ends up disposing the first dead app; the helper keeps one listener per process and re-targets it.
- Files **outside** the entry graph never reload Moost: client-only modules keep Vite's regular browser HMR; `ssrEntry` render-graph modules get Vite's default invalidation so the next SSR render is fresh.
- Root-mounted routes (e.g. `/.well-known/*` for OAuth discovery) need their own mount next to the API one — `prefix: ['/api', '/.well-known']` — or no `prefix` at all.
- A server edit that fails to load (syntax error, bad import) makes requests matching `prefix` (all requests when no `prefix` is set) answer `502` with the error message (instead of falling through to the SPA/SSR fallback); the next edit retries.
- The plugin captures the entry's `app.init()` promise and **awaits it as part of every boot** (initial and reload), so no request is ever served by a half-bound app and the documented `listen()`-then-un-awaited-`init()` entry order is correct under the dev server. A **rejecting** `init()` (bind error, DI audit error, throwing `@MoostInit` hook) logs `✖️  Moost app init failed: …` and answers `502` `Moost app failed to load: …` — the bootError gate is checked BEFORE the captured middleware, because `listen()` ran first and left one behind.
- Dev server restart (`server.restart()` / `r` + Enter) rebuilds and disposes EVERY instance (no `onEject` veto).
- Editing an entry-graph module in middleware+SSR dev re-imports the entry, which re-runs `app.listen()`; the plugin re-captures the patched `MoostHttp.listen()` on each reload so it never re-binds the dev port.

## See also

- [core.md](core.md#app-dispose-moostdispose) — `@MoostDispose`, the hook HMR ejects run.
- [event-http.md](event-http.md) — MoostHttp, local fetch / SSR in-process routing.
- Docs: <https://moost.org/webapp/vite>, <https://moost.org/webapp/ssr>.
