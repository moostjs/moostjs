# CLAUDE.md — @moostjs/event-http

## Overview

HTTP adapter for Moost. Bridges Moost's decorator-driven controller system with the Wooks HTTP framework (`@wooksjs/event-http`). Provides HTTP method decorators, request resolver decorators, response-setting decorators, and body limit controls.

## Key Files

- `src/event-http.ts` — `MoostHttp` class implementing `TMoostAdapter<THttpHandlerMeta>`
- `src/auth-guard.ts` — Auth guard system: `defineAuthGuard()`, `AuthGuard` base class, `Authenticate` decorator, transport extraction
- `src/decorators/http-method.decorator.ts` — `Get`, `Post`, `Put`, `Delete`, `Patch`, `All`, `HttpMethod`
- `src/decorators/resolve.decorator.ts` — `Body`, `Query`, `Header`, `Cookie`, `Url`, `Method`, `Req`, `Res`, `Authorization`, `StatusRef`, `HeaderRef`, `CookieRef`, etc.
- `src/decorators/set.decorator.ts` — `SetHeader`, `SetCookie`, `SetStatus` (interceptor-based)
- `src/decorators/limits.decorator.ts` — `BodySizeLimit`, `CompressedBodySizeLimit`, `BodyReadTimeoutMs`
- `src/decorators/compress.decorator.ts` — `Compress` (per-handler/controller `useResponse().setCompression()` at `BEFORE_ALL`; app-level setting is the wooks `compression` option passed through `new MoostHttp({ compression })`)

## Architecture

```
Moost App → MoostHttp (adapter) → WooksHttp (@wooksjs/event-http) → Node.js http.Server
```

`MoostHttp` wraps a `WooksHttp` instance. On `bindHandler()`, it registers routes via `this.httpApp.on(method, path, handler)`. It provides `WooksHttp`, `HttpServer`, and `HttpsServer` to DI via `getProvideRegistry()`.

## Non-Obvious Patterns

**Event scope held until the response closes.** `bindHandler` sets `manualUnscope: true` and releases the scope with `useResponse().onClose(unscope)` (sent or aborted, incl. a queued pipelined response whose client leaves — wooks handles that), attached through moost's `whenEventScopeRegistered` once the scope is registered in DI, so singleton routes and 404s attach no close listener. `invoke()` children and in-process `fetch()`/`request()` requests (no network socket) unscope when the handler ends. Core `defineMoostEventHandler` additionally holds the scope until the handler lifecycle settles, so a disconnect mid-handler never drops it early. `UPGRADE` handlers take no adapter hold (the socket is handed to the WS server; no HTTP response ever completes) — their scope ends with the handler. Never tie it to the request's `'end'`/`'close'` — they fire once the body is read. Real-server coverage: `event-http.scope.spec.ts` (the in-process `request()` helper does not reproduce the socket lifecycle).

**HTTP-only interceptors skip non-HTTP events.** `@SetStatus`/`@SetHeader`/`@SetCookie`, the body limits and `@Compress` wrap their callbacks in `forHttpEvents` (`src/decorators/http-only.ts`, internal), which checks the event type — not slot presence: a workflow/WS child of an HTTP request reads the parent's request/response through the parent chain and must not touch them. Auth guards are deliberately not wrapped: a WS message can authenticate against its upgrade request through that same chain, and skipping would silently drop the check.

**Double-slash trailing-slash convention.** A route ending with `//` (e.g., `@Get('api//')`) forces a trailing `/` in the URL pattern.

**Ref decorators work as both param and prop decorators.** `StatusRef`, `HeaderRef`, `CookieRef` check the `level` argument. As param decorators, they return the ref object. As property decorators, they use `defineProperty` to proxy the class property to the response state (e.g., `this.status = 201` sets the HTTP status).

**`onNotFound` runs through the interceptor chain.** The 404 handler uses `defineMoostEventHandler` with global interceptors, so CORS, logging, etc. still execute for unmatched routes.

**`Body()` and `Query()` set `paramSource` metadata** (`'BODY'`, `'QUERY'`, `'QUERY_ITEM'`). This is consumed by Moost's validation pipe system and by `@moostjs/swagger` for OpenAPI spec generation.

**Path builders for URL generation.** `MoostHttp` stores `pathBuilders` keyed by handler ID (from `@Id()` or method name), enabling programmatic URL construction with parameter substitution.

**`Query()` with no argument resolves `{}` when the request has no query string** (it was `undefined` up to 0.6.53), so a DTO with all-optional fields validates without `@Optional()`. `Query(name)` resolves `undefined` for a missing item.

**`HEAD` and `OPTIONS` have no convenience wrappers.** Use `HttpMethod('HEAD')` or `HttpMethod('OPTIONS')` directly.

## Auth Guard System

Declarative auth guards with automatic swagger security scheme discovery. Two APIs:

**Functional** — `defineAuthGuard(transports, handler)` returns `TAuthGuardFn`:

```ts
const jwtGuard = defineAuthGuard({ bearer: { format: 'JWT' } }, (transports) => {
  // transports.bearer is the raw token (no "Bearer " prefix)
})
```

**Class-based** — extend `AuthGuard<T>` with static `transports` and `handle()` method:

```ts
@Injectable()
class JwtGuard extends AuthGuard<{ bearer: { format: 'JWT' } }> {
  static transports = { bearer: { format: 'JWT' } } as const
  handle(transports: { bearer: string }) {
    /* verify token */
  }
}
```

**`@Authenticate(guard)`** — registers guard as interceptor + stores `authTransports` in metadata (read by `@moostjs/swagger` for auto-discovery). Accepts both functional and class-based guards, properly typed via `TAuthGuardHandler`.

**Transport types**: `bearer` (Authorization header), `basic` (username/password), `apiKey` (header/query/cookie), `cookie` (named cookie). `extractTransports()` uses `@wooksjs/event-http` composables (`useAuthorization`, `useCookies`, `useHeaders`, `useUrlParams`).
