---
outline: deep
---

# Vue + Moost (SSR)

Build a fullstack Vue + Moost application with server-side rendering, in-process API calls, and zero-config HMR.

## Scaffold a project

```bash
npm create moost -- --ssr
```

Or with a project name:

```bash
npm create moost my-app -- --ssr
```

The scaffolder asks whether to enable SSR (server-side rendering) or run as SPA only. Both modes share the same project structure — the difference is a single line in `vite.config.ts`.

## Project structure

```
my-app/
├── src/
│   ├── controllers/
│   │   └── api.controller.ts    # Moost API routes
│   ├── pages/
│   │   ├── Home.vue             # Landing page
│   │   └── About.vue            # About page
│   ├── main.ts                  # Moost server entry
│   ├── app.ts                   # Vue app factory
│   ├── entry-client.ts          # Client hydration
│   ├── entry-server.ts          # SSR render function
│   └── router.ts                # Vue Router config
├── public/                       # Static assets
├── index.html                    # HTML template
├── vite.config.ts                # Vite + Moost config
└── tsconfig.json
```

No `server.ts` needed — the plugin handles dev serving and auto-generates a production server during build.

## How it works

### vite.config.ts

```ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { moostVite } from '@moostjs/vite'

export default defineConfig({
  server: { port: 3000 },
  plugins: [
    vue(),
    moostVite({
      entry: '/src/main.ts',
      middleware: true,
      prefix: '/api',
      ssrEntry: '/src/entry-server.ts', // remove for SPA-only
    }),
  ],
})
```

The [`moostVite`](/webapp/vite) plugin runs in **middleware mode** — Moost handles `/api/*` routes, everything else falls through to Vite.

### API routes

```ts
// src/controllers/api.controller.ts
import { Controller, Param } from 'moost'
import { Get } from '@moostjs/event-http'

@Controller('api')
export class ApiController {
  @Get('hello/:name')
  hello(@Param('name') name: string) {
    return { message: `Hello, ${name}!`, timestamp: Date.now() }
  }
}
```

### SSR data fetching

With [local fetch](/webapp/fetch) enabled (default), `fetch('/api/...')` calls Moost handlers in-process during SSR — no HTTP round-trip. These self-calls carry the page viewer's identity (authorization, cookies, request id — see [SSR viewer identity](/webapp/fetch#ssr-viewer-identity)), so cookie-guarded endpoints, per-IP rate limits, and request tracing behave as if the browser called the API directly:

```vue
<script setup lang="ts">
import { ref, onServerPrefetch, onMounted, useSSRContext } from 'vue'

const ssrState = import.meta.env.SSR ? useSSRContext()! : (window as any).__SSR_STATE__ || {}
// Restore server-fetched data on the client so hydration matches the server HTML
const data = ref(ssrState.data ?? null)

// Server: in-process fetch via Moost (no network)
onServerPrefetch(async () => {
  const res = await fetch('/api/hello/SSR')
  data.value = await res.json()
  ssrState.state = { ...ssrState.state, data: data.value }
})

// Client fallback for SPA mode (no transferred state)
onMounted(async () => {
  if (!data.value) {
    const res = await fetch('/api/hello/SSR')
    data.value = await res.json()
  }
})
</script>
```

Initializing the ref from the transferred state is what makes the `window.__SSR_STATE__` transfer effective — without it the client hydrates with `null`, mismatches the server-rendered HTML, and refetches on every load.

## The render contract

`entry-server.ts` exports the `render(url, ctx?)` function the server calls for every `GET` or `HEAD` request that is not an API route or a static file. Beyond the app HTML it can return per-page `<head>` tags and control the HTTP response — the whole point of SSR for a public, crawlable site:

```ts
// src/entry-server.ts
import type { TSSRRenderContext, TSSRRenderResult } from '@moostjs/vite/server'

export async function render(url: string, ctx?: TSSRRenderContext): Promise<TSSRRenderResult> {
  // ...render the app for `url`, collect head tags & state...
  return {
    html, // → replaces <!--ssr-outlet--> in the <body>
    state, // → <script>window.__SSR_STATE__=…</script> at <!--ssr-state-->
    head, // → per-page <title>/<meta>/canonical/OG/JSON-LD at <!--ssr-head-->
    modules, // → <link> tags for the chunks of lazy components, before </head>
    status, // → HTTP status code (default 200)
    headers, // → extra response headers
    nonce, // → CSP nonce for the state script and Vite's script tags
  }
}
```

Only `html` is required. The server escapes every `<` in `state` (as `\u003C`), so user data such as `</script>` cannot break out of the script: pass the output of `JSON.stringify` as it is. `html` and `head` are inserted verbatim. Every marker is a plain string replacement, so a marker missing from `index.html` is simply skipped.

### The request context

The second argument, `ctx`, describes the incoming page request. It's optional — a `render(url)` entry works too:

- `ctx.headers` — raw request headers of the page request (`accept-language`, geo headers like `CloudFront-Viewer-*`, A/B or feature-flag cookies).
- `ctx.method` — HTTP method: `GET`, or `HEAD`. A `HEAD` request (uptime monitors, link checkers) renders the page too and gets its status and headers, without the body.
- `ctx.req` — the raw Node `IncomingMessage`, as an escape hatch (socket address, etc.).

Use `ctx` for **viewer-dependent rendering** — picking a locale from `accept-language`, branching on a feature-flag cookie. You do *not* need it to authenticate SSR data fetching: identity headers are forwarded to in-process `fetch('/api/...')` calls automatically (see [SSR viewer identity](/webapp/fetch#ssr-viewer-identity)).

### Head tags for SEO

Per-page `<title>`, `<meta name="description">`, canonical, Open Graph and JSON-LD are why you server-render a public site. Place the `<!--ssr-head-->` marker inside `<head>` in `index.html`:

```html
<!-- index.html -->
<head>
  <!--ssr-head-->
</head>
```

Then return `head` as a ready-to-insert tag string — exactly what a head manager emits (e.g. unhead's `renderSSRHead(head).headTags`) — and those tags land in the crawler-visible initial HTML. Rename the marker with the [`ssrHead`](/webapp/vite#options) option if `<!--ssr-head-->` collides with your template.

### Lazy-loaded components and routes

Components and routes loaded with `import()` or `defineAsyncComponent` render on the server, but their CSS lives in chunk files that `index.html` does not link — without help, the first paint shows the server markup unstyled. Return the ids of the modules the render used as `modules`. With Vue, that is `ctx.modules` of the SSR context passed to `renderToString`:

```ts
// src/entry-server.ts
import { renderToString } from 'vue/server-renderer'
import type { SSRContext } from 'vue/server-renderer'
import { createApp } from './app'

export async function render(url: string) {
  const { app, router } = createApp()
  await router.push(url)
  await router.isReady()

  const ctx: SSRContext = {}
  const html = await renderToString(app, ctx)
  // ...collect head tags...
  return { html, head, modules: ctx.modules }
}
```

The production server looks the modules up in a map the build writes next to the client files and links what Vite loads for their chunks: a `<link rel="modulepreload">` for each chunk and the chunks it imports, a `<link rel="stylesheet">` for their CSS — so components from a chunk shared by several routes are styled too. The links go:

- right before `</head>`, after the tags Vite adds for the entry, so lazy CSS cascades after the entry CSS. The position of the `<!--ssr-head-->` marker does not matter for them;
- without files `index.html` already links, each file once per page;
- with the render's `nonce`, when it returns one.

When the chunk loads in the browser, Vite finds its CSS already linked and does not add it again. Any framework that collects the ids of the rendered modules (paths relative to the Vite root) can return them the same way. In dev, `modules` is ignored.

### Status & headers

`status` and `headers` let a render drive the response:

- Return `status: 404` for a deleted or unknown slug — crawlers and CDNs treat a real 404 far better than a soft-404 (a not-found page served with `200`).
- Set `cache-control` (or any header) via `headers`.
- Redirect with `status: 301` and `headers: { location: '/new-url' }`.

Headers are applied after the default `Content-Type: text/html`, so a render may override it. They also replace the plugin's [`headers`](/webapp/vite#response-headers) option for this page.

### When a render fails

A render that throws or rejects is logged, and the visitor gets a plain-text `500 Internal Server Error` with `Cache-Control: no-store`, without the error message and without the headers set for the page. In dev the text is the error message.

To show your own error page instead, catch inside `render()` — around its whole body, so nothing escapes — and return the page with its status:

```ts
// src/entry-server.ts
import { renderToString } from 'vue/server-renderer'
import type { TSSRRenderResult } from '@moostjs/vite/server'
import { createApp } from './app'

export async function render(url: string): Promise<TSSRRenderResult> {
  try {
    const { app, router } = createApp()
    await router.push(url)
    await router.isReady()
    return { html: await renderToString(app) }
  } catch (error) {
    console.error(error)
    return {
      status: 500,
      html: '<h1>Something went wrong</h1><p>Please try again in a minute.</p>',
      headers: { 'cache-control': 'no-store' },
    }
  }
}
```

Keep the error page static: rendering the app again may fail for the same reason. The client entry still loads on it, so skip hydration there or let the client app replace the page.

### Content Security Policy nonce

A nonce-based CSP needs a fresh nonce per response, on every inline script, in the `Content-Security-Policy` header too. The render owns it: generate it, return it as `nonce`, and send the matching header in `headers`:

```ts
// src/entry-server.ts
import { randomBytes } from 'node:crypto'

export async function render(url: string) {
  const nonce = randomBytes(16).toString('base64')
  // ...render the app...
  return {
    html,
    state,
    nonce,
    headers: {
      'content-security-policy': `script-src 'self' 'nonce-${nonce}'; object-src 'none'; base-uri 'self'`,
    },
  }
}
```

The server then:

- puts `nonce="…"` on the `window.__SSR_STATE__` script;
- replaces Vite's [`html.cspNonce`](https://vite.dev/config/shared-options#html-cspnonce) placeholder in `index.html` with the nonce, so the script and style tags Vite adds (and its `<meta property="csp-nonce">`) carry it. Set the placeholder in `vite.config.ts` itself to use this: `html: { cspNonce: 'CSP_NONCE' }`. A value that another plugin adds to the config is not baked into the production server.

Where no render nonce is set — a render that returns none, the SPA shell, any other static HTML — the placeholder ships unchanged. Never put the placeholder in a `Content-Security-Policy` header: it is a fixed, public value, not a nonce.

Put the nonce on the inline tags you return in `head` yourself (`<script nonce="${nonce}">…`). JSON-LD (`<script type="application/ld+json">`) is data, not script, so CSP does not block it.

The nonce must consist of base64 or base64url characters (`A-Z`, `a-z`, `0-9`, `+`, `/`, `-`, `_`, trailing `=`). Anything else fails the render with a `500` instead of being written into the page. It works the same in dev and in the production server.

## SSR vs SPA

The only difference between SSR and SPA mode is the `ssrEntry` option in `vite.config.ts`:

| | SSR | SPA |
|---|---|---|
| `ssrEntry` | `'/src/entry-server.ts'` | not set |
| First paint | Server-rendered HTML | Empty shell, client renders |
| SEO | Full content in initial HTML | Requires client-side hydration |
| Data fetching | `onServerPrefetch` runs on server | `onMounted` runs on client |

To switch, add or remove `ssrEntry` in your `moostVite()` options.

## Running

### Development

```bash
npm run dev
```

Runs `vite` — opens at [http://localhost:3000](http://localhost:3000). Vue pages have HMR, Moost controllers hot-reload without restart. The plugin handles SSR rendering in dev automatically.

### Production build

```bash
npm run build
```

Produces client assets, SSR bundle, and server bundle to `dist/` in a single pass.

### Production start

```bash
npm run start
```

Runs `node dist/server/server.js` — production server with static file serving, API routes, and SSR rendering (or SPA fallback).

## Custom server entry

Static files are precompressed at build time and the generated server sets cache headers (SSR pages get `Cache-Control: no-cache` unless `render()` returns one) — see [Compression and Caching](/webapp/vite#compression-and-caching). Security headers for every response (pages, static files, API) go in the plugin's [`headers`](/webapp/vite#response-headers) option. If you need custom middleware (compression of SSR/API responses, auth, logging), see the [Custom Server Entry](/webapp/vite#custom-server-entry) section in the Vite Plugin docs.

## Related

- [Vite Plugin](/webapp/vite) — backend mode, middleware mode, HMR, and all plugin options
- [Programmatic Fetch](/webapp/fetch) — in-process route invocation and SSR local fetch
- [Routing & Handlers](/webapp/routing) — HTTP methods, route patterns, controllers
