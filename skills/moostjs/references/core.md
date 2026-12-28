# Core — moost

Moost lifecycle, controller registration, adapter attachment.

- [Scaffold](#scaffold)
- [Mental model](#mental-model)
- [Lifecycle](#lifecycle)
- [App init (`@MoostInit`)](#app-init-moostinit)
- [App dispose (`@MoostDispose`)](#app-dispose-moostdispose)
- [API](#api)
- [Locale and translation](#locale-and-translation)
- [Patterns](#patterns)
- [Gotchas](#gotchas)

## Scaffold

```sh
npm create moost@latest [name] -- [--http|--cli|--ws|--ssr] [--wf] [--oxc] [--force]
```

Project-type flags — pass at most ONE (passing several falls back to the interactive type select):

- `--http` — HTTP server with `@moostjs/event-http`
- `--cli` — CLI with `@moostjs/event-cli`
- `--ws` — standalone WebSocket app with `@moostjs/event-ws` (combined with `--http` it means the WebSocket add-on instead, see below)
- `--ssr` — Vue SSR/SPA with `@moostjs/vite` (the flag also enables SSR and skips the SSR/SPA toggle)

Add-on / other flags — each pre-selects the answer and skips the matching interactive toggle:

- `--ws` (with `--http`) — WebSocket add-on on top of the HTTP app
- `--wf` — workflow example (applied for HTTP projects)
- `--oxc` — oxlint + oxfmt tooling
- `--force` — overwrite a non-empty target directory without asking

Any prompt not answered by a flag is asked interactively; with all relevant flags passed the scaffold runs fully non-interactively.

## Mental model

- **Controllers** — `@Controller()` classes with handler methods
- **Adapters** — `TMoostAdapter<H>` implementations bridging an event source (HTTP/CLI/WS/WF/…) to handlers
- **Handlers** — methods decorated with `@Get`/`@Cli`/`@Message`/`@Step`/…
- **Pipes** — transform/resolve/validate handler args
- **Interceptors** — cross-cutting before/after/error logic

No module abstraction: controllers register directly on the Moost instance. Moost itself is a controller — decorating methods on a Moost subclass makes them handlers.

## Lifecycle

```
new Moost(opts?)               // logger, globalPrefix
app.adapter(adapter)           // attach (order irrelevant functionally)
app.registerControllers(...)   // classes, instances, or [prefix, ctrl] tuples
await app.init()               // async — bind all handlers, call adapter.onInit()
adapter.listen(3000)           // adapter-specific; may come before or after init()
```

During `init()`:

1. Adapter `getProvideRegistry()` entries merged into DI.
2. Controller methods scanned for handler metadata.
3. `adapter.bindHandler(opts)` called per handler.
4. `@MoostInit` methods run (post-bind, complete overview) — see below.
5. `app.addInitHook` functions run in the same pass as `@MoostInit` (see below).
6. `adapter.onInit(moost)` called, then `adapter.onReady(moost)` once every adapter's `onInit` is done (the CLI runs its command there).

## App init (`@MoostInit`)

Run a controller method **once at boot** — after all controllers are bound (complete `getControllersOverview()`) and before adapters serve. For one-time setup that needs the final route table (e.g. derive a controller's actual mounted path, warm a cache, validate config).

```ts
import { Moost, Controller, MoostInit, InjectMoost } from 'moost'

@Controller('auth')
class AuthController {
  @MoostInit({ priority: 0 }) // lower priority runs first; default 0
  init(@InjectMoost() moost: Moost) {
    // or constructor-inject Moost
    const overview = moost.getControllersOverview() // COMPLETE here
  }
}
```

| #   | Invariant                                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Runs after all `bindHandler` calls, before `adapter.onInit` — `getControllersOverview()` is complete (incl. `handlers[].registeredAs[].path`). A SINGLETON constructor runs _during_ bind and sees a PARTIAL overview — use `@MoostInit` instead.                                     |
| 2   | Runs exactly once per `init()` — per APP, not per instance. A singleton KEPT across a dev reload (no `Moost`/adapter/rebuilt dep in its ctor — see [vite.md](vite.md#gotchas)) runs its hooks AGAIN on the same instance for each new app → make such hooks idempotent.               |
| 3   | SINGLETON controllers only, and only REGISTERED ones (`registerControllers` / `@ImportController`) — hooks are collected at bind; a `@MoostInit` on a class that is only injected never runs. `@MoostInit` on a `FOR_EVENT` controller throws at bind.                                |
| 4   | Args resolve via the RESOLVE pipe ONLY — resolver-based decorators (`@InjectMoost`/`@Resolve`/`@Const`/`@HandlerPaths`) work; `@Inject` is a no-op on method params (yields `undefined` — it works only on constructor params); TRANSFORM/VALIDATE pipes and interceptors do NOT run. |
| 5   | Runs in a synthetic init context — kind-specific request composables (`useRequest`/`useHeaders`/`useRouteParams`/`useCookies`) fail (no request event data); context-based composables (`useLogger`, `useControllerContext`, `useHandlerPaths`) work, as do DI and `app.getLogger()`. |
| 6   | Ordered by `priority` ascending (default 0) across ALL controllers, then registration order.                                                                                                                                                                                          |
| 7   | Async hooks awaited; a throwing hook rejects `init()` (fail-fast).                                                                                                                                                                                                                    |

Key imports: `import { MoostInit, InjectMoost } from 'moost'`. `@InjectMoost` injects the running `Moost`; constructor injection of `Moost` also works (it's in the provide registry).

### Programmatic hooks (`app.addInitHook`)

`app.addInitHook(fn, { priority? })` is the non-decorator form, for `FOR_EVENT` controllers, injected-only classes and library code that gets `Moost` via DI. `fn(app)` runs in the same pass and context as `@MoostInit` hooks (priority ascending, default 0, then registration order; before `adapter.onInit`; throw rejects `init()`).

| Registered                                                       | Behavior                                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| before the pass (also from a controller constructor during bind) | queued, runs in the pass                                                 |
| during the pass (from another hook)                              | runs later in the same pass                                              |
| after the pass                                                   | runs once immediately (async), NOT stored; failure is logged, not thrown |

No de-duplication (same fn twice runs twice; per-request callers such as `FOR_EVENT` constructors should guard non-idempotent work themselves). Hooks registered before/during a pass re-run on re-init like `@MoostInit` hooks; late ones do not, so register before `init()` to get a hook on every init.

### Resolving a handler's mounted path

Common `@MoostInit` task: get a handler's _actual_ composed path (e.g. to scope a cookie). Don't hand-walk `getControllersOverview()` — use the helpers (all yield **all distinct** paths; `getHandlerPaths` returns `string[]`, `useHandlerPaths` is async and must be awaited):

```ts
import { getHandlerPaths, useHandlerPaths } from 'moost'

@MoostInit() init(@HandlerPaths('refresh') paths: string[]) {}         // param resolver
@MoostInit() async init() { await useHandlerPaths('refresh') }        // composable (current controller)
getHandlerPaths(moost, AuthController, 'refresh')                      // pure fn, anywhere
```

| #   | Invariant                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Returns ALL distinct mounted paths — a method can resolve to several (multi-prefix `@ImportController`, multiple verbs, multiple `registeredAs`). Don't assume one.                                                                  |
| 2   | `[]` when nothing matches — check and warn at boot.                                                                                                                                                                                  |
| 3   | `opts` is `TGetHandlerPathsOptions` (exported from `moost`): `opts.type` filters by event type (`'HTTP'`); `opts.predicate(h)` narrows by transport detail (e.g. HTTP verb `h.handler.method`) without coupling core to a transport. |
| 4   | `@HandlerPaths(method?)`/`useHandlerPaths(method?)` default `method` to the current context method — in `@MoostInit` that's the init method, so pass the handler method name explicitly.                                             |

## App dispose (`@MoostDispose`)

Teardown counterpart of `@MoostInit`: release what a singleton owns (cache client, queue consumer, DB handle, timer, watcher) on shutdown **and** when the [vite dev plugin](vite.md) ejects the instance on hot reload.

```ts
import { Injectable, MoostDispose } from 'moost'

@Injectable() // works on any SINGLETON — not just controllers
class CacheClient {
  @MoostDispose({ priority: 0 }) // lower priority runs first; default 0; NO arguments
  async close() {
    await this.client.quit()
  }
}

await app.dispose() // graceful shutdown; adapters first, then hooks
```

Graceful shutdown wiring: `app.disposeOnSignals()` — default `['SIGTERM','SIGINT']`, returns an unregister fn. NEVER hand-write `process.once(sig, () => app.dispose())` in the entry: under the vite dev server the entry re-executes per reload, so that stacks one listener per dead app (Node's listener-leak warning at 10) and Ctrl-C then disposes the FIRST app. `disposeOnSignals()` keeps ONE listener per signal per process (state on `globalThis`) and re-targets it at the newest app; signals union across calls. On signal: remove the listeners FIRST, then `dispose()`, then re-raise the same signal → Node's default exit status (143/130), NOT `exit(0)`. Process 1 of a container (the kernel ignores the re-raised signal there) exits with that status itself. Second signal while disposing → Node's default handling (exit 128+n; the listeners are already removed). A rejecting `dispose()` warns and the signal is re-raised anyway.

| #   | Invariant                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Two triggers, same hooks: `app.dispose()` and a `@moostjs/vite` HMR eject. Process signals NEVER fire on HMR — a resource leaking one handle per dev reload means its owner lacks a `@MoostDispose`.                                  |
| 2   | At most once per instance, ever (tracked per instance): a second `dispose()`, or an eject followed by a shutdown, runs nothing. `dispose()` returns the first call's promise.                                                         |
| 3   | SINGLETON controllers AND `@Injectable()` singletons (hooks are discovered from live instances at dispose time, not at bind). On a `FOR_EVENT` **controller** it throws at bind; on a `FOR_EVENT` **injectable** it is never invoked. |
| 4   | Order: every adapter's `onDispose(moost)` (stop intake; started in registration order without waiting for each other, awaited together; `MoostHttp` closes connections still open after its `disposeTimeout`, default 5 s, so SSE or busy clients never block the hooks), THEN waits until NO `runDetached` run is left (runs started meanwhile included), THEN instance hooks + `addDisposeHook` fns by ascending `priority`, ties in discovery order (instance hooks first). All awaited, sequentially. |
| 5   | Hook takes NO arguments (no pipes, no resolvers) — inject what it needs in the constructor.                                                                                                                                           |
| 6   | Errors are best effort: every remaining hook still runs; `dispose()` then rejects with an `AggregateError` naming each failing `Class.method`; an HMR eject only warns and keeps reloading.                                           |
| 7   | No `@MoostDispose` method but `[Symbol.asyncDispose]()` (preferred) or `[Symbol.dispose]()` present → that is used as the single priority-0 hook.                                                                                     |
| 8   | `dispose()` does NOT clear DI registries or metadata caches — it only runs teardown.                                                                                                                                                  |

`app.addDisposeHook(fn, { priority?, phase? })` — programmatic `@MoostDispose` for what the app itself owns (a timer / sweep / consumer started in an init hook); `fn(app)` runs in the SAME pass as instance hooks (after adapters), ascending `priority` (instance hooks first on ties), awaited, failures collected into the `AggregateError` as `Moost.addDisposeHook(<fn name>)`. Registered after `dispose()` was called → never runs. `{ phase: 'drain' }` → runs WHILE the adapters stop (new connections refused, open responses still awaited), together, `priority` ignored, awaited: end SSE streams / long polls there, else they hold `dispose()` for the whole `disposeTimeout`. Never close there what running requests still use.

### Background work (`app.runDetached`)

```ts
void this.app.runDetached('welcome-mail', () => this.mailer.sendWelcome(email)) // inject `app: Moost`
const timer = setInterval(() => void app.runDetached('sweep', sweepExpired), 60_000)
app.addDisposeHook(() => clearInterval(timer))
```

`runDetached(name, fn, { logger? })`: fresh ROOT event (kind `detachedKind`, `eventTypeKey` = `'DETACHED'`, NOT a child of the calling request → no request composables, pass data via closure), own `FOR_EVENT` DI scope released when `fn` settles, app as controller context (`useControllerContext().instantiate()` works), otel span `DETACHED <name>`; `dispose()` waits after the adapters stop until no run is left (runs started meanwhile — a request finishing during the close, a run starting another — included), before the dispose hooks; a timer whose runs overlap (run outlasting its interval) keeps it waiting → skip a tick while the previous run is going. From the dispose hooks on (and after `dispose()`) it is REFUSED: `fn` not called, warns on the run's logger, resolves `undefined`. Resolves `fn`'s result or `undefined` on failure — logged (default logger: `app.getLogger(name)`), NEVER rejects. Not a job queue (no persistence/retry/restart recovery) — durable jobs belong in a queue; stop its consumer via `addDisposeHook`.

Key imports: `import { MoostDispose, disposeInstances } from 'moost'`. `disposeInstances(instances, { logger?, onError?: 'warn' \| 'throw' })` → `Promise<{ hooks, errors, disposed }>` runs the same hooks for a set of objects you own (what the vite plugin calls on ejected instances).

## API

### `new Moost(opts?: TMoostOptions)`

- `globalPrefix?: string` — prepended to all event paths
- `logger?: TConsoleBase` — defaults to console-backed `ProstoLogger`

### Methods

| Method                                            | Notes                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `adapter<T>(a: T): T`                             | attach adapter; returns the adapter                                                                                             |
| `registerControllers(...ctrls)`                   | classes / instances / `[prefix, ctrl]` tuples                                                                                   |
| `init(): Promise<void>`                           | must be awaited                                                                                                                 |
| `dispose(): Promise<void>`                        | graceful shutdown — adapters' `onDispose`, then `@MoostDispose` hooks; idempotent. See [App dispose](#app-dispose-moostdispose) |
| `addDisposeHook(fn, { priority?, phase? })`       | programmatic dispose hook (same pass as `@MoostDispose`; `phase: 'drain'`: while adapters stop). See [App dispose](#app-dispose-moostdispose)                           |
| `runDetached(name, fn, { logger? })`              | run `fn` as its own root `DETACHED` event with its own DI scope; never rejects. See [Background work](#background-work-apprundetached) |
| `applyGlobalInterceptors(...items)`               | class ctors, `TInterceptorDef`, or `TInterceptorData`                                                                           |
| `applyGlobalPipes(...pipes)`                      | `TPipeFn` or `TPipeData`                                                                                                        |
| `setProvideRegistry(reg)`                         | merges DI providers                                                                                                             |
| `setReplaceRegistry(reg, opts?)`                  | DI class replacements; `opts.override: false` = register a default (also on `setProvideRegistry`)                               |
| `getReplacement(Class)` / `hasReplacement(Class)` | app-level replacement lookup                                                                                                    |
| `getReplaceRegistry()`                            | frozen copy of app-level registry                                                                                               |
| `getLogger(topic?)`                               | scoped logger                                                                                                                   |
| `getControllersOverview()`                        | introspection — returns `TControllerOverview[]` (type exported from `moost`)                                                    |
| `getGlobalInterceptorHandler()`                   | for not-found paths in custom adapters                                                                                          |

### `@Controller(prefix?)`

Class decorator. Prepends `prefix` to all handler paths. Auto-sets `@Injectable(true)` (SINGLETON) if not already injectable.

### `@ImportController(ctrl, provide?)` / `@ImportController(prefix, ctrl, provide?)`

Nest a sub-controller; its prefix is appended to the parent's. `ctrl` may be `() => Ctrl` for lazy / circular refs.

```ts
@Controller('api')
@ImportController(UsersController)
@ImportController('v2', UsersControllerV2)
class AppController {}
```

## Locale and translation

Moost ships NO i18n runtime: the app registers ONE translator (a plain map or any library); moost picks the request locale, translates HTTP error bodies, and gives code `useTranslate()`. No translator → nothing changes (no translation, no `Vary`).

```ts
import { formatMessage, getTranslatorLocales, Locale, registerMessages, setTranslator, translateErrorBody, useLocale, useTranslate, useTranslation } from 'moost'

setTranslator({ en: {}, de: { NAME_TAKEN: 'Name {name} vergeben' } })  // map: locales = keys, first = default (rule 4a); {name} filled from params
setTranslator((id, params, { locale, event }) => text | undefined, { locales: ['en', 'de'] }) // function: return FINAL text; list locales
setTranslator((id, params, { locale, scope }) => …, { locales, scope: () => tenantId })  // per-tenant wording (rule 12)
setTranslator((id, params, { locale, path, code }) => …, { locales, pathPrefix: false }) // per-field wording; top message without `path: ` (rule 13)
setTranslator(undefined)                                   // remove
const t = useTranslate(ctx?); t(id, params?, fallback?)     // translator text (final) → else fallback as is → else formatMessage(registered template ?? id, params)
registerMessages({ NAME_TAKEN: 'The name {name} is taken' }) // global code → English template; idempotent per object; packages call it on import
useTranslation(ctx?)  // undefined without translator/locale; { locale, partition, key, t, messages() }
useLocale().get() / .set('de'); @Locale() locale            // any event kind; children inherit
```

| # | Rule |
|---|------|
| 1 | Id = stable UPPER_SNAKE `code` when the message has one, else the English source text. One namespace across app + packages. |
| 2 | Translator result is FINAL — never re-filled. Fill is single-pass `{name}` (`formatMessage`): param values containing `{x}` are not expanded; missing params keep the placeholder. |
| 3 | `fallback` is final, NEVER filled: pass already-filled English text, or `registerMessages()` the template and pass no fallback — never a template as fallback. |
| 4 | Every `setTranslator()` call, and every `registerMessages()` that adds/changes a template, starts a new generation → `useTranslation().key` changes, `messages()` recomputed. Async-loaded languages: load before `listen`, or call `setTranslator` again after loading. |
| 4a | Map WITHOUT the source language (`setTranslator({ de })`) → `de` is the default for no-header AND `Accept-Language: en` requests. Always `{ en: {}, de }`. |
| 4b | Function translator WITHOUT `locales` → no default locale policy, no `key`, no error-body translation unless the app's `resolveLocale` / `useLocale().set()` gives a locale. Pass `{ locales }`. |
| 5 | Translator throws → English fallback, logged once (per `setTranslator`). |
| 6 | `MoostHttp` that creates its WooksHttp: default `resolveLocale` = `useAcceptLanguage().negotiate(getTranslatorLocales(), locales[0])` (no header → first locale; adds `Vary`; a single locale is used as is, no `Vary`); locales read per request. App `resolveLocale` replaces it. |
| 7 | Same `MoostHttp`: every error body goes through `translateErrorBody` BEFORE the app's `transformErrorBody` (which still runs, with the untranslated body, if translation throws — logged once). A passed-in `WooksHttp` is untouched — give it a `resolveLocale` (rule 6) and call `translateErrorBody(body, ctx)` in its transform. |
| 8 | `translateErrorBody`: `errors[]` entries (+ `details`) by `code` unless `custom: true`, else by message, fallback = entry message; top message equal to `errors[0]`'s `message` or `path: message` follows that entry, also in a coded body (entry without a translation and not `custom` → by the body's `code`); else body `code` → `t(code, params, message)`; else top message by text. Returns the same body when no translation. Errors inside a normal answer: `translateErrorBody({ message: '', errors }).errors`. Per-field ctx and `pathPrefix`: rule 13. |
| 9 | Clients branch on `code`, NEVER on `message` text. |
| 10 | `messages()` = registered codes translated with placeholder params (`{ min: '{min}' }`), only those differing from English; memoized per `key` (`undefined` outside the translator's locales or past the scope cap — don't memoize then). Own caches: one entry per `partition` (locale, + scope if any), replaced when `key` changes. Plurals / ICU `#` / number formatters can't work → plain `{count}` / `{{count}}` in translations of registered codes. |
| 11 | i18next: `keySeparator: false`, `nsSeparator: false`, `interpolation.escapeValue: false`; wrap with `i18next.exists(id, { ...params, lng })` (`count` picks the plural key) → `undefined` when missing. |
| 12 | Per-tenant/brand/group wording: `setTranslator(t, { scope: () => string \| number \| undefined })`. `scope` runs in the event context on every translation taken (keep it cheap: read an already-resolved value). Derive it from a VALIDATED value (authenticated principal's tenant), `undefined` for unknown tenants — NEVER raw request input (header/query): untrusted input can exhaust the cache slots and turn caching off for real tenants. Result → translator `ctx.scope` (finite number → its string; `undefined`/other values = shared wording, no `scope` prop) and partitions every cache via `key`/`partition` (rule 10). Translator MUST be pure per (id, params, locale, scope). First 32 distinct scopes per generation get a `key`; later ones → `key` undefined (translated per request). `scope` throws → shared wording, no `key`, logged once. Own per-partition caches: clear on `setTranslator()` if scopes change over time. atscript-db (`/meta`) and atscript-ui (wf form schemas) cache per scope too. |
| 13 | Per-field wording: `translateErrorBody` passes each `errors[]` entry's (+ `details`) `path` (string, `''` = root), `code`, and `custom: true` (entry carries the app's own message — don't override it by code/path) in the translator ctx; a top message translated by the body's `code` gets that `code`. Only error bodies (never cached) carry them — `useTranslate()`/`messages()` don't, so per-path wording never reaches `messages()`. `setTranslator(t, { pathPrefix: false })`: the top message that repeats `errors[0]` becomes that entry's text alone — also when the entry has no translation (English text); no-locale requests untouched (default keeps `path: <translated>`). |

## Patterns

### Extending Moost

```ts
class MyApp extends Moost {
  @Get('hello/:name')
  hello(@Param('name') name: string) {
    return `Hello, ${name}!`
  }
}
const app = new MyApp()
app.adapter(new MoostHttp()).listen(3000)
await app.init()
```

### Shared controller across event types

```ts
@Controller('greet')
class GreetController {
  @Get(':name')
  @Cli(':name')
  greet(@Param('name') name: string) {
    return `Hello, ${name}!`
  }
}
```

## Gotchas

- `init()` is async — must be awaited. Routes are bound inside.
- `@Controller()` defaults to SINGLETON (not FOR_EVENT). Singleton controllers are instantiated once during `init()` in a synthetic event context — composables reading request data do not work in SINGLETON constructors.
- `adapter()` call order does not affect behavior.
- `registerControllers()` accepts classes OR instances; prefer classes so DI instantiates them.
- Each adapter filters handlers by its own type — adding an adapter doesn't accidentally double-bind.
- Two apps in one process (typical in tests): adapters created without their own Wooks app (`new MoostHttp()`, `new MoostCli()`, …) share the process-wide global Wooks, so both apps' routes land in ONE router. A request on a route both register runs the first app's chain; if it throws, its error (e.g. a 429 from a rate-limit guard) is swallowed and the second app's chain answers. `init()` of the second app warns once per Wooks instance; the router also warns once per app, naming the first route both register (`Route "GET /x" is already registered by another app on the shared router`). Moost's warning: only adapters that created their own Wooks app warn; apps sharing one Wooks app they pass in stay silent. The router warning: any app whose `WooksHttp` was created without a Wooks, so two `new MoostHttp(createHttpApp())` apps get it (Moost's warning stays silent for them); it goes to the wooks logger (console, `[wooks]` topic), NOT the Moost app's logger — `MoostHttp` passes no logger to `createHttpApp` unless you set `logger` in its options. Fix (both warnings): `clearGlobalWooks()` before creating each app (e.g. `beforeEach`) — the next adapter gets a fresh global Wooks. (A `WooksHttp` passed to `MoostHttp` is used as is: it loses MoostHttp's error-body translation and locale negotiation.) `app.dispose()` does NOT unregister routes. Re-initialising the same app and `@moostjs/vite` reloads (they clear the global Wooks) don't warn.
