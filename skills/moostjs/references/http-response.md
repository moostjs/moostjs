# HTTP Response Control — @moostjs/event-http

Set status, headers, cookies, compression, body limits, errors. Setup/routing: [event-http.md](event-http.md). Auth: [http-auth.md](http-auth.md).

- [Static decorators](#static-decorators)
- [Refs (dynamic)](#refs-dynamic)
- [Response compression](#response-compression)
- [Body limits](#body-limits)
- [HttpError](#httperror)
- [Types](#types)
- [Gotchas](#gotchas)

Static decorators register `AFTER_ALL`-priority interceptors. Refs are Proxy-based reactive bindings — set at runtime. Ref decorators work as parameter or property (on `FOR_EVENT`) decorators.

## Static decorators

Default status with none set (wooks `getDefaultHttpStatus(method, hasBody)`, table `DEFAULT_HTTP_STATUS`, both re-exported): POST with a body → `201`, any other method with a body → `200`, no body → `204`.

### `@SetStatus(code, opts?)`

```ts
@Post('users') @SetStatus(201)
create() { return { created: true } }
@SetStatus(200, { force: true })   // override any status already set (handler or after hooks)
```

### `@SetHeader(name, value, opts?)`

```ts
@SetHeader('x-powered-by', 'moost')
@SetHeader('cache-control', 'no-store')
@SetHeader('x-hint', 'see /docs', { status: 400 })
@SetHeader('x-error',      'true',       { when: 'error' })
@SetHeader('x-request-id', 'abc',        { when: 'always' })
```

Options: `force?: boolean` (by default `@SetHeader` replaces the app's `defaultHeaders` but keeps a header the handler or an interceptor set; `force: true` overwrites that too), `status?: number` (only when the response is sent with this status: the default one, one set by the app, the one of a thrown or returned `HttpError`, 500 for another error), `when?: 'always' | 'error' | 'ok'` (default `'ok'` = success-only; with `status` `'always'`, so `{ status: 400 }` covers a thrown 400).

### `@SetCookie(name, value, attrs?)`

Only sets if the cookie hasn't been set yet in the response.

```ts
@SetCookie('session', 'abc123', { maxAge: '1h', httpOnly: true })
```

`TCookieAttributesInput`: `maxAge`, `expires`, `domain`, `path`, `secure`, `httpOnly`, `sameSite`, etc.

Durations (cookie `maxAge`, `setCacheControl({ maxAge, sMaxage })`, `setAge()`): time string (`'1h'`, `'1.5h'`, `'1d12h'`) or a number of **SECONDS**; rendered as whole seconds; cookie `maxAge <= 0` → `Max-Age=0`. Bare digit strings (`'3600'`), `''`, `'15x'`, non-finite numbers throw `TypeError`.

## Refs (dynamic)

### `@StatusRef()`

```ts
@Get('process')
process(@StatusRef() status: TStatusRef) {
  if (cond) status.value = 202
  return { status: 'processing' }
}
```

Property form (needs `FOR_EVENT`):

```ts
@Injectable('FOR_EVENT') @Controller()
class C {
  @StatusRef() status = 200
  @Get('test') test() { this.status = 201; return 'created' }
}
```

A ref property writes its initial value on EVERY response of the controller; without one (`@CookieRef('session') session!: string`) it writes only what the app assigns.

### `@HeaderRef(name)` / `@CookieRef(name)` / `@CookieAttrsRef(name)`

```ts
@HeaderRef('x-custom')      header: THeaderRef     // value: string | string[] | undefined
@CookieRef('session')       cookie: TCookieRef     // { value, attrs? }
@CookieAttrsRef('session')  attrs:  { value: TCookieAttributes }
```

Usage:

```ts
header.value = `generated-${Date.now()}`
cookie.value = generateToken()
attrs.value  = { maxAge: '1h', httpOnly: true, secure: true }
```

## Response compression

OFF by default. App-level: `new MoostHttp({ compression: true | THttpCompressionOptions })` (passed to wooks `createHttpApp`). Options: `threshold` (1024 B), `encodings` (`['br', 'gzip']`, client q-values decide, order breaks ties), `brotliQuality` (4), `gzipLevel` (6), `filter(contentType, response)` (default `isCompressibleType` — text/JSON/XML/JS/SVG/NDJSON/WASM, not `text/event-stream`).

```ts
@Controller('reports')
@Compress(false) // class: every handler
class ReportsController {
  @Get('full')
  @Compress() // method replaces class (not layered on it); true = app settings or defaults
  full() {
    return bigReport()
  }
  @Get('arch')
  @Compress({ brotliQuality: 6, threshold: 4096 }) // layered over app settings
  arch() {
    return archive()
  }
}
// runtime: useResponse().setCompression(false)  (from @wooksjs/event-http)
```

`@Compress(value = true)` = `BEFORE_ALL` before-interceptor calling `useResponse().setCompression(value)` → runs before guards/arg resolution, so it also covers guard/pipe/handler error responses. 404s follow the app setting; non-HTTP events are skipped (gotcha 5). Re-exported: `isCompressibleType`, types `THttpCompressionOptions`, `THttpCompressionEncoding`.

Never compressed: streams / fetch `Response` bodies, `text/event-stream`, bodies without a `Content-Type`, `204`/`206`/`304`, bodies with `Content-Encoding` already set, `Cache-Control: no-transform`, in-process `fetch()`/`invoke()`/SSR local fetch. Adds `Vary: Accept-Encoding`; weakens a strong `ETag`. Full rules: https://wooks.moost.org/webapp/compression

Already-serialized JSON string (e.g. from a cache) → return the STRING with `@SetHeader('content-type', 'application/json')` (or `useResponse().setHeader(...)`), NOT `new Response(str)`: a string with an explicit `Content-Type` is sent as is (no re-serialization) and is compressible; a fetch `Response` never is. Long-lived shared objects → `prerenderJson(obj)` (serialized once, compressed once per coding).

**BREACH**: body with a secret (CSRF/session token, API key) + attacker-influenced text (reflected query) → `@Compress(false)` on that handler, or split secret and reflected input into separate responses. Compress in ONE layer (adapter OR proxy/`compression()` middleware) — a Connect `compression()` middleware still compresses `@Compress(false)` responses.

## Body limits

All interceptor-based. Per-handler (`@…`) or global (`global…`).

```ts
@Post('upload')
@BodySizeLimit(50 * 1024 * 1024)            // max inflated — default 10 MB
@CompressedBodySizeLimit(5 * 1024 * 1024)   // max compressed — default 1 MB
@BodyReadTimeoutMs(30_000)                  // read timeout — default 10 s
upload() {}

// Global:
app.applyGlobalInterceptors(
  globalBodySizeLimit(20 * 1024 * 1024),
  globalCompressedBodySizeLimit(2 * 1024 * 1024),
  globalBodyReadTimeoutMs(15_000),
)
```

## HttpError

```ts
throw new HttpError(404, 'Not Found')
throw new HttpError(422, { message: 'Validation failed', errors: [...] })
throw new HttpError(409, { message: `Name "${name}" taken`, code: 'NAME_TAKEN', params: { name } })
```

Object body needs `message`; optional `code` (UPPER_SNAKE, for clients/translation) + `params` (message values); other fields pass through. Rendered body = your fields + `statusCode` + `error` (status text); `statusCode` in your body is not needed. `HttpError<T extends object>`; rendered type `THttpErrorBody<T>` (re-exported). Rewrite every error body (router 404 + non-HttpError 500 included) with `new MoostHttp({ transformErrorBody(body, error, ctx) })` — result must be a plain object with numeric `statusCode` + string `message`, else ignored and logged; with a translator registered the body it gets is already translated by `code` ([core.md](core.md#locale-and-translation)). Uncaught exceptions → HTTP 500. Format (JSON vs HTML) adapts to the `Accept` header.

Conditional requests (automatic, no opt-in): a GET/HEAD `200` with an `ETag` (handler-set or prerendered) or `Last-Modified` → `304` on matching `If-None-Match` / `If-Modified-Since`; a GET/HEAD that would be 2xx → `412` (error body, `no-store`) when `If-Match` (strong compare; compressed responses carry a WEAK tag → `setCompression(false)` on optimistic-concurrency GETs) / `If-Unmodified-Since` fails. Rules: https://wooks.moost.org/webapp/caching#conditional-get-304

## Types

`TStatusRef` / `THeaderRef` / `TCookieRef` / `TCookieAttributes` are exported from `@moostjs/event-http`; mutate `.value` (value shapes shown inline in [Refs](#refs-dynamic)).

## Gotchas

1. `@SetStatus` registers an `after` hook only — never applied to error responses regardless of `force`. With `force` it overrides any status already set (by the handler via `@StatusRef`/`useResponse()` or by earlier after hooks); without `force` it is a no-op once any status is set.
2. `@SetCookie` won't overwrite a cookie already set in the response.
3. `@SetHeader` won't overwrite a header the app set (e.g. via `@HeaderRef`) unless `force: true`; it does replace one of `defaultHeaders` (compared by value: a handler setting the default's own value counts as untouched — with a `no-store` default, choose between `no-store` and a cacheable value in the handler, not with the decorator); default `when` is `'ok'` (success-only) — use `'always'`, `'error'` or a `status` to run on errors. Error responses are never cacheable: `Cache-Control`/`Expires` and representation headers set before the failure are dropped and `Cache-Control: no-store` is sent — a `cache-control` from `@SetHeader(…, { when: 'error' | 'always' })` included. A cacheable error = build it: `useResponse().setStatus(404).setHeader('cache-control', 'public, max-age=60')` + return the body (handler-built responses are untouched).
4. Ref decorators return Proxy objects — mutate `.value`, not a plain field.
5. `@SetStatus` / `@SetHeader` / `@SetCookie` / `@Compress` / body-limit decorators and `global…` limits act on HTTP events only — CLI / workflow / WS events of a mixed controller (also a workflow started from an HTTP handler with `eventContext`) are skipped, never touching the parent request/response.
6. Global limit interceptors apply to every HTTP handler.
