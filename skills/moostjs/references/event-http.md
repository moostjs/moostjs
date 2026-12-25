# HTTP Adapter — @moostjs/event-http

Moost adapter over `@wooksjs/event-http`. For request data see [http-request.md](http-request.md); response control [http-response.md](http-response.md); auth [http-auth.md](http-auth.md).

- [Setup](#setup)
- [MoostHttp API](#moosthttp-api)
- [Route decorators](#route-decorators)
- [Path syntax](#path-syntax)
- [Handler returns](#handler-returns)
- [DI-exposed services](#di-exposed-services)
- [Local fetch / SSR](#local-fetch--ssr)
- [Re-exports](#re-exports)
- [Gotchas](#gotchas)

## Setup

```bash
npm create moost@latest [name] -- --http
# or
pnpm add @moostjs/event-http moost
```

Minimal server:

```ts
import { MoostHttp, Get } from '@moostjs/event-http'
import { Moost, Controller, Param } from 'moost'

@Controller()
class AppController {
  @Get('hello/:name')
  greet(@Param('name') name: string) { return `Hello, ${name}!` }
}

const app = new Moost()
app.adapter(new MoostHttp()).listen(3000)
app.registerControllers(AppController)
await app.init()
```

## MoostHttp API

```ts
new MoostHttp()                       // create a new WooksHttp
new MoostHttp(wooksHttpOptions)       // forwarded to createHttpApp (incl. `compression`, see http-response.md)
new MoostHttp(existingWooksHttp)      // reuse an instance
```

`disposeTimeout` (ms, default `5000`): how long `app.dispose()` waits for running requests before it closes their connections; keep-alive connections end after their current response, an open SSE stream or long poll takes the whole timeout unless an `app.addDisposeHook(fn, { phase: 'drain' })` ends it. Keep it below the kill grace period (`docker stop` 10 s). With your own `WooksHttp` passed in, the default applies.

App-level wooks options pass straight through: `trustProxy` (`false` default | hops | IP/CIDR list | `{ addresses, hops }` | `(addr, hop) => boolean` — drives `@Ip()`, `protocol()`, `host()`; see [http-request.md](http-request.md#ip--iplist)), `proxyHeaders` (`'x-forwarded'` | `'forwarded'`), `transformErrorBody(body, error, ctx)` (every error body incl. router 404; runs AFTER the built-in `translateErrorBody`), `resolveLocale()` (locale policy for `useLocale()` / `@Locale()`; default = `Accept-Language` vs the translator's locales). Both defaults apply only when `MoostHttp` creates the WooksHttp ([core.md](core.md#locale-and-translation)). Re-exported types: `TTrustProxy`, `TTrustProxyCapped`, `TTrustProxyFn`, `TProxyHeaders`, `TForwardedInfo`, `TFetchPeer`, `TTransformErrorBody`, `THttpErrorBody`; helpers `useAcceptLanguage`, `DEFAULT_HTTP_STATUS`, `getDefaultHttpStatus`.

| Method | Returns | Notes |
|---|---|---|
| `listen(port?, ...)` | `Promise<void>` | Node `server.listen` overloads |
| `getHttpApp()` | `WooksHttp` | underlying engine |
| `getServerCb(onNoMatch?)` | `RequestListener` | for custom HTTP/HTTPS servers; with `onNoMatch(req, res)` = middleware mode: an unmatched request goes to `onNoMatch` BEFORE any Moost event starts (no interceptors/DI scope/tracing; composables unavailable inside it — use raw `req`/`res`) |
| `fetch(request, peer?)` | `Promise<Response \| null>` | in-process route invocation (SSR) / fetch-runtime entry (Bun, Deno, edge); `null` = no route, decided before any event starts, body left unread; `peer: TFetchPeer = { remoteAddress?, encrypted? }` — the connection's peer for a fetch runtime (without it and outside a calling request the client is UNKNOWN: `@Ip()` = `''`, list/predicate `trustProxy` trusts nothing); inside a request it inherits the caller's client + locale |
| `request(input, init?)` | `Promise<Response \| null>` | convenience fetch; relative paths prefixed with `http://localhost` |
| `invoke(method, path, { body?, rawBody?, contentType?, isolate?, prepare? })` | `Promise<R>` | run another route's full pipeline INSIDE the current request; resolves to the handler's value / rejects with its error (guard `reply(err)` too); 404 `HttpError` when no route. See gotcha 9 |
| `withHttpContext(req, res, fn)` | `Promise<{ result, response }>` | run `fn` inside an HTTP context seeded from a real `(req, res)`, no route dispatch — nested `fetch()` inherits identity (see [Local fetch / SSR](#local-fetch--ssr)) |

### Integrating with existing server

```ts
const http = new MoostHttp()
app.adapter(http)
createServer(tlsOptions, http.getServerCb()).listen(443)
await app.init()
```

## Route decorators

All from `@moostjs/event-http`. Underlying: `HttpMethod(method, path?)`.

| Decorator | HTTP method |
|---|---|
| `@Get(path?)` | GET |
| `@Post(path?)` | POST |
| `@Put(path?)` | PUT |
| `@Delete(path?)` | DELETE |
| `@Patch(path?)` | PATCH |
| `@All(path?)` | `*` (any) |
| `@HttpMethod(method, path?)` | e.g. `'HEAD'`, `'OPTIONS'` |
| `@Upgrade(path?)` | UPGRADE (for WebSocket handshake) |

Valid methods: `GET`, `PUT`, `POST`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`, `UPGRADE`, `*`.

### Path defaults

```ts
@Get()         // path = method name → GET /getUsers
@Get('')       // controller root    → GET /
@Get('list')   // explicit           → GET /list
```

### Route params

Import sources per decorator: see the [http-request.md table](http-request.md#table).

```ts
@Get('users/:id')
find(@Param('id') id: string) {}

@Get(':type/:type/:id')
get(@Params() p: { type: string[]; id: string }) {}
```

## Path syntax

```ts
@Get('flights/:from/:to')                  // slash-separated
@Get('dates/:year-:month-:day')            // hyphen-separated
@Get('time/:hours(\\d{2})h:minutes(\\d{2})m')  // regex-constrained
@Get('rgb/:color/:color/:color')           // repeated param → array
@Get('*')                                  // wildcard
@Get('*.js')                               // wildcard with suffix
@Get('*/test/*')                           // multiple wildcards → array
@Get('*(\\d+)')                            // regex-constrained wildcard
```

### Controller prefix & nesting

```ts
@Controller('api/v1/users')
class UserController {
  @Get('')      // GET /api/v1/users
  @Get(':id')   // GET /api/v1/users/123
}

@Controller('api')
@ImportController('users', () => UserController)
@ImportController('products', () => ProductController)
class ApiController {}
```

## Handler returns

Whatever the handler returns becomes the response:

| Return | Content-Type |
|---|---|
| `string` | `text/plain` |
| object / array | `application/json` |
| `boolean` / `number` | `text/plain` (stringified) |
| Node `Readable` (e.g. `fs.createReadStream(...)`) | streamed |
| fetch `Response` | forwarded as-is |

Web `ReadableStream` is NOT supported — it falls into the object branch and gets JSON.stringify'd to `{}`. Wrap with `Readable.fromWeb()` or return inside a fetch `Response`. Async works. Uncaught errors that are no `HttpError` → HTTP 500 `Internal Server Error` (JSON or HTML based on `Accept`), the full error is logged; `new MoostHttp({ exposeErrors: true })` sends their own text.

## DI-exposed services

Attaching `MoostHttp` adds these to the DI container:

| Token | Type |
|---|---|
| `WooksHttp`, `'WooksHttp'` | underlying engine |
| `HttpServer` | `http.Server` |
| `HttpsServer` | `https.Server` |

```ts
@Injectable()
class MyService { constructor(private ws: WooksHttp) {} }
```

## Local fetch / SSR

`MoostHttp` supports in-process route invocation — no network round-trip.

```ts
await http.fetch(new Request('http://localhost/api/users'))   // Web Standard
await http.request('/api/users', { method: 'GET' })            // convenience
// returns null if no route matches
```

When called from within an HTTP context, identity headers are auto-forwarded from the parent context (default set: `authorization`, `cookie`, `accept-language`, `x-forwarded-for`, `x-request-id`), and `Set-Cookie` from the inner call propagates back onto the parent response. Customize via the `forwardHeaders` option (`string[]` or `false` to disable) in `new MoostHttp(wooksHttpOptions)`. Headers already set on the programmatic request are never overwritten.

**`forwardHeaders` REPLACES the default list** — a bare `['my-header']` silently drops `authorization`/`cookie`. To extend: `forwardHeaders: [...DEFAULT_FORWARD_HEADERS, 'cloudfront-viewer-address']` (`import { DEFAULT_FORWARD_HEADERS } from '@moostjs/event-http'`).

### `withHttpContext(req, res, fn)` — identity for non-routed work

Runs `fn` inside an HTTP context seeded from a real `(req, res)` without route dispatch — the seam for SSR page renders and any other non-routed work whose nested `fetch()`/`request()` calls should carry the caller's identity. Never writes to `res`; drain buffered cookies yourself:

```ts
const { result, response } = await http.withHttpContext(req, res, () => render(url))
for (const cookie of response.getSetCookieStrings()) res.appendHeader('set-cookie', cookie)
```

`@moostjs/vite` does this automatically for SSR renders ([vite.md](vite.md#render-contract), `ssrFetchForwarding` option) — reach for `withHttpContext` directly only in custom servers.

### `enableLocalFetch(http)` — patch `globalThis.fetch`

Routes `/…` through MoostHttp; non-matching requests fall through to the original fetch with the body intact.

```ts
const teardown = enableLocalFetch(http)
// fetch('/api/users') now goes through MoostHttp in-process
teardown()  // restore original fetch
```

## Re-exports

From `@moostjs/event-http`: `httpKind`, `HttpError`, `useHttpContext`, `DEFAULT_FORWARD_HEADERS` and `securityHeaders(opts?)` (+ type `SecurityHeadersOptions`; `securityHeaders()` = recommended response security headers for `new MoostHttp({ defaultHeaders })` or the vite plugin's `headers`); private JSON: add `'cache-control': 'no-store'` to `defaultHeaders` and allow caching per route with `@SetHeader` — on Back, Chrome answers the requests a loading page makes from its HTTP cache without revalidating, even after another user signed in, `isCompressibleType` (default compression filter, see [http-response.md](http-response.md#response-compression)), `prerenderJson` (re-exported from `@wooksjs/event-http`; `prerenderJson(obj, { etag?: true })` serializes a long-lived response object once and reuses the JSON whenever a handler returns that same object — with `etag`, a matching `If-None-Match` on a GET/HEAD 200 answers `304`; never mutate a registered object). `MoostHttp` implements `TMoostAdapter<THttpHandlerMeta>` — `THttpHandlerMeta` (`{ method, path }`) is exported for code that inspects or extends the adapter.

## Gotchas

1. `@Get()` (no arg) uses the **method name** as path. `@Get('')` is the controller root.
2. `listen()` before `init()` is fine — the server starts immediately and routes attach during `init()`; requests arriving before `init()` get 404s.
3. Route params are always strings; use pipes to coerce.
4. Trailing `//` in a path forces a trailing slash in the URL.
5. Decorator import sources (`moost` vs `@moostjs/event-http`): see [http-request.md](http-request.md#table).
6. Default 404 handler runs through the global interceptor chain (`MoostHttp` options take no `onNotFound`: answer a miss in a global interceptor) — but only when `MoostHttp` creates its own Wooks app; when you pass a pre-built `WooksHttp` instance, configure `onNotFound` on it yourself.
7. `forwardHeaders: ['x']` replaces the default identity set (silent loss of `authorization`/`cookie` forwarding) — spread `DEFAULT_FORWARD_HEADERS` to extend.
8. In-process calls with **no** caller HTTP context (and no `peer`) arrive anonymous with an UNKNOWN client — `@Ip()` = `''` — per-IP rate limiting then buckets every such call (e.g. all SSR renders fleet-wide) under one subject. Wrap the caller in `withHttpContext` (`@moostjs/vite` does it for SSR renders).
9. `invoke()`: the route sees ITS body (`body` → `@Body`/`useBody`/`@RawBody`/`rawBody()`; none given → empty, never the caller's), own route params / controller context / `FOR_EVENT` scope (released when the handler settles), but the CALLER's request, headers, URL, query. Status/headers/cookies it sets are discarded (detached response); `getRawRes()` writes still hit the caller's socket. `prepare(ctx)` gets the route's child context (seed slots / read what the route left after it settled). Get the adapter with `useControllerContext().instantiate(MoostHttp)`.
