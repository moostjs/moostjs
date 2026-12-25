# Decorators & Metadata — moost

Decorators run through `getMoostMate()` — singleton `Mate` in the `'moost'` workspace. Metadata attaches to classes/methods/props/params; read at bind time.

- [Common decorators](#common-decorators)
- [TMoostMetadata](#tmoostmetadata)
- [TMoostHandler](#tmoosthandler)
- [Custom decorators](#custom-decorators)
- [Gotchas](#gotchas)

## Common decorators

| Decorator | Target | Metadata written |
|---|---|---|
| `@Controller(prefix?)` | class | `controller: { prefix }`; auto-adds `injectable: true` |
| `@ImportController(ctrl?, provide?)` / `(prefix, ctrl)` | class | `importController[]` |
| `@Injectable(scope?)` | class | `injectable: true \| 'SINGLETON' \| 'FOR_EVENT'` (default `true` = SINGLETON) |
| `@Inherit(inherit = true)` | class / method / prop | `inherit: boolean` — enable metadata inheritance from the parent class; `@Inherit(false)` on an overridden member opts out of the merge |
| `@Description(str)` | any | `description` |
| `@Label(str)` | any | `label` |
| `@Value(v)` | any | `value` |
| `@Id(str)` | any | `id` |
| `@Optional()` | param / prop | `optional: true` |
| `@Required()` | param / prop | `required: true`; also appends to class `requiredProps` |
| `@MoostInit({ priority? })` | method | `moostInit: { priority }` — run once at boot, post-bind. Semantics: [core.md](core.md#app-init-moostinit) |
| `@MoostDispose({ priority? })` | method | `moostDispose: { priority }` — run once when the instance is disposed (`app.dispose()` / vite HMR eject). Semantics: [core.md](core.md#app-dispose-moostdispose) |
| `@InjectMoost()` | param / prop | resolver returning the running `Moost` instance |
| `@HandlerPaths(method?, opts?)` | param / prop | resolver → `string[]` of a handler's mounted paths. [core.md](core.md#resolving-a-handlers-mounted-path) |
| `ApplyDecorators(...ds)` | any | composition helper (wraps `mate.apply`) |

## TMoostMetadata

`import type { TMoostMetadata, TMoostParamsMetadata, TMoostHandler } from 'moost'` — the shapes returned by `mate.read(...)`. Read fields by purpose, not by re-deriving the interface:

| Field(s) | Written by | Read where |
|---|---|---|
| `id`, `label`, `description`, `value`, `optional`, `required`, `requiredProps` | `@Id`/`@Label`/`@Description`/`@Value`/`@Optional`/`@Required` | adapters, swagger, validation tooling |
| `controller.prefix`, `importController[]` | `@Controller`/`@ImportController` | controller binding (prefix composition) |
| `injectable`, `provide`, `replace` | `@Injectable`/`@Provide`/`@Replace` | DI (Infact) |
| `handlers` (`TMoostHandler[]`) | handler decorators (`@Get`, `@Cli`, …) — METHOD meta only | adapters filter by `handler.type` |
| `interceptor`, `interceptorHook`, `interceptors` | `@Interceptor` (class), `@Before`/`@After`/`@OnError` (methods), `@Intercept` | interceptor chain assembly |
| `pipes` | `@Pipe` | pipe chain assembly |
| `resolver` | `@Resolve` and everything built on it (`@Param`, `@Body`, …) | the built-in resolve pipe |
| `type`, `returnType` | TS `emitDecoratorMetadata` (automatic) | pipes (type coercion), swagger |
| `inherit` | `@Inherit` | Mate inheritance policy |
| `properties` | Mate `collectPropKeys` (automatic) | DI property resolution |
| `loggerTopic` | `@LoggerTopic` | `@InjectMoostLogger` |
| `moostInit` | `@MoostInit` | init-hook collection |
| `moostDispose` | `@MoostDispose` | dispose-hook discovery (read from live instances at dispose time, not at bind) |
| `params` | param decorators (sparse array, index = param position) | argument/constructor resolution |

**Param-only fields live on `TMoostParamsMetadata`**, accessed via `meta.params[index]` (NOT on class/method meta): `inject` (`@Inject`), `fromScope` (`@InjectFromScope`), `circular` (`@Circular`), `validated` (set by a decorator that checks the value itself; validation pipes skip it), `paramSource`/`paramName` (set by `@Param` to `'ROUTE'`; HTTP decorators set `'QUERY'`/`'QUERY_ITEM'`/`'BODY'`).

`getMoostMate()` is typed with class/prop/param extensions: `getMoostMate<ClassExt, PropExt, ParamExt>()`.

## TMoostHandler

One entry per handler decorator on a method: a `type` discriminator plus an optional `path`, extended with adapter-specific fields. Adapter-specific shapes:
- HTTP: `{ type: 'HTTP', method, path }`
- CLI:  `{ type: 'CLI', path }`
- WF:   `{ type: 'WF_STEP' | 'WF_FLOW', path }`
- WS:   `{ type: 'WS_MESSAGE' | 'WS_CONNECT' | 'WS_DISCONNECT', event?, path? }`

## Custom decorators

### Functional (via `getMoostMate()`)

```ts
// scalar write
mate.decorate('field', value)
// push to array
mate.decorate('handlers', entry, true)
// functional — receive/return meta
mate.decorate((meta, level, key, index) => { meta.custom = 'x'; return meta })
// compose
mate.apply(d1, d2, d3)
// read
mate.read(ClassOrInstance)
mate.read(ClassOrInstance, 'methodName')
```

### Handler decorator (push to `handlers`)

```ts
function MyEvent(path?: string): MethodDecorator {
  return getMoostMate().decorate('handlers', { type: 'MY_EVENT', path: path ?? '' }, true)
}
```

### Parameter resolver

```ts
function CurrentUser(): ParameterDecorator & PropertyDecorator {
  return Resolve(() => decodeToken(useHeaders().authorization), 'currentUser')
}
```

Resolver runs at `RESOLVE` priority via the built-in resolve pipe; it receives `(metas, level)` where `level` is `'PARAM' | 'PROP' | 'CLASS' | 'METHOD'`.

### Custom metadata extension

Two patterns depending on whether your library's fields should be visible on the shared `TMoostMetadata`. Pick by who reads the metadata: yourself + other moost-aware tooling → augment; you alone → isolate.

**Augment the moost workspace + ship a typed wrapper (recommended).** When your decorators write metadata you'll later read — eliminates magic strings, casts, and duck-typing. Augment `TMoostMetadata` / `TMoostParamsMetadata` via TypeScript declaration merging, then export `get<LibName>Mate()` returning `getMoostMate()` typed against your additions.

```ts
// my-lib/mate.ts
import { type Mate, type TMateParamMeta, type TMoostMetadata, getMoostMate } from 'moost'

interface MyLibMeta {
  mylib_action?: { name: string; opts?: { default?: boolean } }
}
interface MyLibParamsMeta {
  mylib_action_param?: 'id' | 'ids'
  mylib_input_form?: { type: Function; name: string }
}

declare module 'moost' {
  interface TMoostMetadata extends MyLibMeta {}
  interface TMoostParamsMetadata extends MyLibParamsMeta {}
}

export type MyLibMate = Mate<
  TMoostMetadata & { params: (TMateParamMeta & MyLibParamsMeta)[] },
  TMoostMetadata & { params: (TMateParamMeta & MyLibParamsMeta)[] }
>

export function getMyLibMate(): MyLibMate {
  return getMoostMate<MyLibMeta, MyLibMeta, MyLibParamsMeta>() as MyLibMate
}
```

Use it everywhere your library reads or writes:

```ts
// scalar form — both key and value are type-checked
function MyAction(name: string): MethodDecorator {
  return getMyLibMate().decorate('mylib_action', { name })
}

// callback form — `current` is typed; no `as` cast inside or on the return
function MyDefault(): MethodDecorator {
  return getMyLibMate().decorate(current => ({
    ...current,
    mylib_action: { ...current.mylib_action, name: current.mylib_action?.name ?? '' },
  })) as MethodDecorator
}

// reader — typed return, dot access
const meta = getMyLibMate().read(ctor.prototype, 'methodName')
const action = meta?.mylib_action                      // typed
const form = meta?.params?.[0]?.mylib_input_form       // typed
```

Conventions:
- **Namespace every key** (`mylib_*`) — augmentations share one workspace; collisions silently overwrite.
- Augment via `interface ... extends MyLibMeta` (single source of truth), not field-by-field at the `declare module` site.
- Re-export `MyLibMeta` / `MyLibParamsMeta` if downstream consumers may layer their own augmentations on top.

**Separate workspace (adapter-private state).** When metadata is read only by your own adapter/library and should not appear on `TMoostMetadata`, spin up an isolated `Mate` — no augmentation, zero collision surface:

```ts
import { Mate } from '@prostojs/mate'
const myMate = new Mate<TMyAdapterMeta, TMyAdapterMeta>('my-adapter')
```

Tradeoff: invisible to anything reading via `getMoostMate()` (other moost-aware tooling, swagger, otel, @aooth/arbac-moost).

### Inheritance

Opt-in, and the flag goes on the **inheriting subclass** (the class whose metadata is being read), NOT on the base class. `@Inherit()` on the subclass enables inheritance of class meta and of every member — inherited members, undecorated overrides, and decorated overrides alike; on a subclass method/prop it enables just that member.

```ts
class Base { @Get('health') health() { return 'ok' } }

@Inherit()
class App extends Base {}  // inherits @Get('health')
```

Merge rules (shallow, own keys win — except the accumulating lists of rule 2):

1. **Decorated override under class-level `@Inherit()` MERGES** — parent method meta (route bindings, guards, descriptions) merged under the override's own, so adding e.g. a rate-limit decorator keeps the parent's `@Get`/`@Post` binding.
2. **Interceptors, guards and pipes ACCUMULATE; routes and imports replace; params merge (rule 3)** — under `@Inherit()`, on the class and on overridden methods:
   - Accumulated (parent first + own, then priority-sorted): interceptors (`@Intercept`, `@Authenticate`), pipes, `@Authenticate` in swagger (AND-combines inherited + own guards), prop decorators (base `@Resolve`/`@Const` props still resolve when the subclass adds its own). So `@Authenticate(guard)` on a subclass keeps the base's error-mapping interceptor — don't re-declare it on the subclass.
   - Dedup: the same interceptor/pipe REFERENCE on both levels is kept once (parent's position, subclass's priority/name); a factory called on each level (`@Intercept(makeX())`) yields two entries that both run (an `after` envelope wraps twice).
   - NOT accumulated: route `handlers` (an override's own `@Get('x')` serves only `x`), `@ImportController` (own list replaces the base's).
   - A subclass can't remove a base class's class-level interceptors — method `@Inherit(false)` drops only the parent METHOD's meta; put a guard you want to vary on the subclasses or a separate base. Without `@Inherit()` (or class `@Inherit(false)`) nothing flows.
3. **Method params merge per index** — a param with no own decorators inherits the parent's resolvers and pipes; a param that re-declares `@Body()` etc. uses only its own, its own type included.
   - Type (validation goes by it): own if it names a class or primitive (`dto: OwnDto`, `id: string`); else (`any`, interface, union, array) the parent's, so a guard on an override never switches validation off. Another shape than the parent's? Give the param its own class, or re-declare `@Body()`.
   - Pass-through: `find(...args: Parameters<Base['find']>) { return super.find(...args) }` gets ALL parent params. An override that declares fewer params gets only those.
4. **`@Inherit(false)` on an overridden member = full replacement** — only own metadata; the parent's route is NOT bound (a deliberate drop: silent in the route-drop warning, rule 8). Class-level `@Inherit(false)` = deliberate opt-out (also silences the route-drop warning, rule 8).
5. **Ctor params**: a *decorated* subclass with NO declared constructor inherits the parent's ctor param meta automatically (DI resolves it, no `@Inherit()` needed); a declared constructor uses own params only — re-declare `@Inject` there. An entirely undecorated subclass inherits NOTHING (not even `injectable`), and an undecorated intermediate class breaks the automatic fallback (it walks one level only).
6. **`@Inherit()` on only the base class does nothing** — the subclass's own meta stays `undefined` and no route is bound.
7. **Routes never flow without `@Inherit()`** — `@Controller('own')` on the subclass replaces the prefix but does NOT carry the parent's routes; the app boots, DI works, every inherited endpoint 404s.
8. **Bind-time warnings** — `init()` warns (never throws) when a registered controller does not bind some of its ancestors' route handlers — also when it re-declares the others — both without an `@Inherit` decision and when `@Inherit()` is present but an undecorated intermediate class breaks the chain (`@Inherit()` bridges one level at a time; the warning names the dropped `Class.method()`s and the broken link) — and when a DI-instantiated class lacks ctor param meta while a decorated ancestor declares some (fix: `@Inherit()` on the intermediate class(es), or re-declare; logged also when the inherited constructor then throws without its deps and `init()` rejects). Deliberate drops stay silent: class-level `@Inherit(false)` (all routes), or an override marked `@Inherit(false)` without a route decorator (that one). Silence with `new Moost({ diagnostics: { inheritance: 'off' } })` (default `'warn'`).

Subclass shapes at a glance (parent = `@Controller('p')` + routes + ctor deps):

| Subclass | Prefix | Injectable | Ctor params | Parent routes |
|---|---|---|---|---|
| no decorators | — | — | — | dropped |
| `@Inherit()` (empty) | parent | parent | parent | all |
| `@Controller('own')`, no own ctor | own | own | parent (auto) | dropped |
| `@Controller('own')` + own ctor | own | own | own | dropped |
| `@Inherit()` + own ctor | parent | parent | own | all |
| `@Controller('own')` + `@Inherit()` | own | parent | parent | all, under own prefix |
| `@Inherit(false)` | — | — | parent (auto) | dropped (deliberate) |

## Gotchas

- `getMoostMate()` is a singleton — all decorators share one workspace.
- `mate.read()` returns `undefined` if no metadata has been written.
- `params` array is sparse: index = parameter position.
- Mate is configured with `readType: true` (captures TS design-time types via `emitDecoratorMetadata`) and `collectPropKeys: true` (aggregates decorated property keys into `meta.properties`).
- For array fields (`handlers`, `interceptors`, `pipes`) pass `true` as the third `decorate()` arg to append; otherwise you overwrite.
