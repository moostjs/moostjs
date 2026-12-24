# Interceptors — moost

Onion-model wrappers around handler execution. Two APIs: functional (`TInterceptorDef`) and class-based (`@Interceptor` + `@Before`/`@After`/`@OnError`).

- [Priority](#priority)
- [Phases](#phases)
- [@Intercept](#intercept)
- [Functional API](#functional-api)
- [Class-based API](#class-based-api)
- [useControllerContext](#usecontrollercontext)
- [Patterns](#patterns)
- [Gotchas](#gotchas)
- [Key imports](#key-imports)
- [See also](#see-also)

## Priority

`TInterceptorPriority`: `BEFORE_ALL`(0) < `BEFORE_GUARD`(1) < `GUARD`(2) < `AFTER_GUARD`(3) < `INTERCEPTOR`(4) < `CATCH_ERROR`(5) < `AFTER_ALL`(6).

- `before` runs lower → higher priority.
- `after` / `onError` run in LIFO (onion): inner first.

Typical use: `GUARD` for auth/authorization, `CATCH_ERROR` for error formatting, `BEFORE_ALL`/`AFTER_ALL` for telemetry.

## Phases

```
before (can reply() to short-circuit)
  → arg resolution
    → handler
  → after (can reply() to replace response) | onError (can reply() to recover)
```

If no `onError` calls `reply()`, the error is re-thrown.

### After/error chain

The after phase is ONE chain over the **current value**, innermost interceptor first:

- each hook gets the current value — the handler result as replaced by the hooks that ran before it (`reply()`), not the original;
- current value is an `Error` → the interceptor's `error` hook runs, otherwise its `after` hook;
- an `after`/`error` hook that **throws**, or `reply()`s an `Error`, switches the rest of the chain to error hooks (the thrown error is raised unless a later hook recovers);
- a non-Error `reply()` recovers the chain — later interceptors run their `after` hooks with it;
- every hook gets the value that entered the chain as 3rd arg `original` (class-based: `useInterceptOriginal()`) — for loggers/tracing that need the raw handler result.

Consequence: an error raised in an `after` hook reaches only the error hooks of interceptors that run AFTER it in the chain — those with a LOWER priority value (outer). A `CATCH_ERROR` interceptor sees errors from `after` hooks registered at `AFTER_ALL` (they run first), not from `INTERCEPTOR`-level ones.

What the chain means for common interceptors:

- an OUTER error-only hook (logger/audit) does NOT see an error an inner `CATCH_ERROR` hook recovered with a non-Error reply — its `after` hook gets the recovered body instead → loggers read `original` (`useInterceptOriginal()`) in `after` too (`if (original instanceof Error) …`);
- an OUTER `after` envelope (`reply({ data: response })`) also wraps error bodies produced by `CATCH_ERROR` → skip when `original instanceof Error`;
- `reply(new HttpError(...))` from an error hook after a handler THROW is thrown, like the handler's error: HTTP renders the error response, the other adapters see a throw;
- a hook throwing a non-Error also switches to error hooks (routing = `raised || value instanceof Error`).

## @Intercept

```ts
@Intercept(handler, priority?, name?)
```

`handler` = class constructor (class-based) or `TInterceptorDef` object. Apply to class or method. The `priority` arg **overrides** the handler's own priority.

```ts
@Intercept(AuthGuard, TInterceptorPriority.GUARD)
@Controller('api')
class ApiController {}

class UserController {
  @Intercept(rateLimiter)
  @Get('search')
  search() {}
}
```

Register globally:

```ts
app.applyGlobalInterceptors(errorHandler, authGuard, cliHelpInterceptor())
```

## Functional API

A `TInterceptorDef` (`import type { TInterceptorDef } from 'moost'`) is a plain object with up to three hooks plus an optional `priority` and `_name` (for tracing: the `define…Interceptor()` helpers take it from a named hook function, `defineBeforeInterceptor(function adminGuard(reply) {…})`; `@Intercept(def, priority, name)` sets it per use; an arrow function has none → `<anonymous>`). Hook signatures: `before(reply)`, `after(response, reply, original)`, `error(error, reply, original)` — each `void | Promise<void>`; `reply(value)` short-circuits or replaces the response; `response`/`error` is the chain's current value, `original` the value that entered it (see [After/error chain](#after-error-chain)).

### Helper factories (from `moost`)

```ts
const guard = defineBeforeInterceptor((reply) => { /* … */ }, TInterceptorPriority.GUARD)
const wrap  = defineAfterInterceptor((response, reply) => { /* … */ }, TInterceptorPriority.AFTER_ALL)
const catch_= defineErrorInterceptor((error, reply) => { /* … */ }, TInterceptorPriority.CATCH_ERROR)
const multi = defineInterceptor({ before, after }, TInterceptorPriority.INTERCEPTOR)
```

`defineInterceptor(def, priority?)` always overwrites `def.priority` with its second argument (default `INTERCEPTOR`) — set priority via the argument, not inside the def object.

## Class-based API

```ts
@Interceptor(priority?, scope?)   // scope = 'SINGLETON' | 'FOR_EVENT' (default SINGLETON)
class MyInterceptor {
  @Before()
  check(@Overtake() reply: TOvertakeFn) { /* reply(…) to short-circuit */ }

  @After()
  transform(@Response() response: unknown, @Overtake() reply: TOvertakeFn) {}

  @OnError()
  handle(@Response() error: Error, @Overtake() reply: TOvertakeFn) {}
}
```

- `@Overtake()` param decorator — injects the `reply` function.
- `@Response()` param decorator — injects the chain's current value: the response (in `@After`) or the Error (in `@OnError`), as replaced by earlier hooks. `useInterceptOriginal()` returns the value that entered the chain.
- `@Interceptor` auto-adds `@Injectable`.

Composable equivalents (what the decorators read): `useOvertake()` returns the reply fn (`TOvertakeFn`) in every functional or class hook; in `@After`/`@OnError` methods only, `useInterceptResult()` returns the chain's current value and `useInterceptOriginal()` the value that entered the chain (functional hooks get both as arguments). Their `setOvertake`/`setInterceptResult`/`setInterceptOriginal` counterparts are exported for adapters that drive the interceptor chain manually — application code never calls them.

## useControllerContext

Access controller runtime inside a functional interceptor:

```ts
const { getController, getMethod, getRoute, getPrefix,
        getControllerMeta, getMethodMeta, getParamsMeta, getPropMeta,
        getPropertiesList, getScope,
        instantiate } = useControllerContext()

const meta = getMethodMeta<{ myField?: string }>()
const svc  = await instantiate(SomeService)   // DI-resolved
```

`instantiate(Class)` creates instances through the DI container respecting scopes and provide/replace registries.

Hot path needing only the controller instance / method / route / prefix (permission interceptors, tracing, access checks called several times per request): `getControllerContext(ctx?)` from `moost` returns the current dispatch's record `{ instance, method, route, prefix }` — no API object, no throw inside an event context (outside one it throws, like every composable). `undefined` only before a handler is dispatched (e.g. a tracing hook ahead of routing) or in an event without a moost handler. 404s DO have a record: the app as `instance`, `method`/`route` `''` — guard with `cc?.method` to skip them. Replaced on each dispatch (forked children, fall-through handlers write their own); read-only, never mutate it. Keep `useControllerContext()` for metadata readers and `instantiate()`.

## Patterns

### Auth guard

```ts
import { defineBeforeInterceptor, TInterceptorPriority } from 'moost'
import { HttpError } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http' // NOT re-exported by @moostjs/event-http

const authGuard = defineBeforeInterceptor((reply) => {
  const { authorization } = useHeaders()
  if (!authorization) reply(new HttpError(401, 'Missing authorization'))
}, TInterceptorPriority.GUARD)
```

### Response wrapper

```ts
const wrap = defineAfterInterceptor((response, reply) => {
  if (!(response instanceof Error)) reply({ data: response, timestamp: Date.now() })
})
```

### Global error handler

```ts
const errorHandler = defineErrorInterceptor((error, reply) => {
  // HttpError has no public statusCode — read it via the `body` getter
  const status = error instanceof HttpError ? error.body.statusCode : 500
  reply({ error: error.message, status })
}, TInterceptorPriority.CATCH_ERROR)
app.applyGlobalInterceptors(errorHandler)
```

### Class-based with DI

```ts
@Interceptor(TInterceptorPriority.GUARD, 'FOR_EVENT')
class RoleGuard {
  constructor(private authService: AuthService) {}
  @Before()
  async check(@Overtake() reply: TOvertakeFn) {
    const user = await this.authService.getCurrentUser()
    if (!user.hasRole('admin')) reply(new HttpError(403))
  }
}
```

## Gotchas

- `@Interceptor` auto-adds `@Injectable` — don't double-decorate.
- `reply(value)` in `before` skips the later interceptors and the handler. `reply(undefined)` is NOT a reply: later guards and the handler run (cache miss: `reply(cache.get(key))` is safe). A promised reply is settled before the chain goes on, same rule: resolves to `undefined` = no reply; `Error` / rejection = refused.
- A guard's `reply(new HttpError(401))` refuses every event kind, like a throw: HTTP renders it; everywhere else the final `Error` is THROWN — `@Upgrade` answers the request with the HTTP status of the error, no message (a browser only sees close code 1006), `@Connect` closes the connection, `@Message` sends an error reply, a workflow step/flow rejects `start()`/`resume()` and no further step runs. Same for a handler that RETURNS an Error. Over WS only a `WsError` keeps its code and message (an `HttpError` becomes 500 "Internal Error").
- One method per phase in an `@Interceptor` class: a second `@Before` (or `@After` / `@OnError`), own or inherited under another name, throws at `init()`. Overriding the inherited method is fine. A class with NO hook method also throws at `init()` (typical cause: a guard subclass without `@Inherit()`).
- `after` receives the current (possibly replaced) response; `onError` receives the current `Error`; both get the original value as 3rd arg.
- An error thrown in an `after` hook goes to the `error` hooks of the interceptors that run after it (lower priority value), never to ones that already ran — put an after hook that may throw (e.g. one that runs a workflow) at `AFTER_ALL` so `CATCH_ERROR` interceptors see its errors.
- `after` / `onError` are LIFO — the interceptor whose `before` ran last (highest priority value) runs its `after`/`onError` hook first.
- The `priority` arg on `@Intercept()` overrides the class's own priority.
- Under `@Inherit()`, class- and method-level interceptors accumulate along `extends` (base first; a subclass can't remove the base's). Dedup and factory rules: [decorators.md](decorators.md#inheritance) rule 2.
- Global interceptors also run for not-found handlers via `getGlobalInterceptorHandler()`.
- Only `TInterceptorDef` objects and `@Interceptor` classes can be registered — passing a bare factory function (`() => ({ before() {} })`) throws `Invalid interceptor ... must be TInterceptorDef or @Interceptor class` at bind time. A SINGLETON `@Interceptor` class is resolved once per guarded controller instance and its hook bindings are reused (a later event runs them without a DI lookup); a `FOR_EVENT` one (or one a replace registry swaps for a `FOR_EVENT` class) is resolved per event. Class-level `@Pipe` on an interceptor class also applies to its own constructor/property DI.

## Key imports

```ts
import { Intercept, Interceptor, Before, After, OnError, Overtake, Response,
         defineBeforeInterceptor, defineAfterInterceptor, defineErrorInterceptor,
         defineInterceptor, TInterceptorPriority, useControllerContext, getControllerContext,
         useInterceptOriginal } from 'moost'
import type { TInterceptorDef, TOvertakeFn } from 'moost'
import { HttpError } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
```

## See also

- [pipes.md](pipes.md) — arg resolution runs after `before`; pipe errors route to `onError`
- [di.md](di.md) — class-based interceptors resolve through DI (scope `'SINGLETON' | 'FOR_EVENT'`)
- [http-auth.md](http-auth.md) — ready-made HTTP auth guards
- [http-response.md](http-response.md) — `HttpError` semantics
