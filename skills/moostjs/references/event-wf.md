# Workflow Adapter — @moostjs/event-wf

Moost adapter over `@wooksjs/event-wf` + `@prostojs/wf` for multi-step workflows with pause/resume, schemas, and HTTP/email outlets.

- [Concepts](#concepts)
- [MoostWf](#moostwf)
- [Decorators & composables](#decorators--composables)
- [Schemas & flow control](#schemas--flow-control)
- [Start / resume / TFlowOutput](#start--resume--tflowoutput)
- [Error handling](#error-handling)
- [Spies](#spies)
- [Outlets](#outlets)
- [Integration (HTTP / CLI)](#integration-http--cli)
- [Gotchas](#gotchas)

## Concepts

- **Step** — method with `@Step('id')`; reads/mutates shared context.
- **Schema** — array defining execution order, conditions, loops.
- **Context** — typed shared state across steps.
- **Workflow entry** — `@Workflow('id')` + `@WorkflowSchema<T>([...])`.
- **`TFlowOutput`** — result of `start()`/`resume()`: finished | paused (resume) | failed (retry).

Use workflows for multi-stage processes needing branching, pause for external input, auditability, or time-spanning execution.

**Key imports.** Every symbol in this file is exported from `'@moostjs/event-wf'` — the single entry point. That includes the outlet toolkit re-exported from `@wooksjs/event-wf` (`createHttpOutlet`, `createEmailOutlet`, `createOutletHandler`, `handleWfOutletRequest`, `useWfOutlet`, `useWfFinished`, `useWfStrategy`, `swapStrategy`, `renewStateToken`, `useWfState`, `wfKind`) and the outlet primitives re-exported from `@prostojs/wf/outlets` (`outlet`, `outletHttp`, `outletEmail`, `EncapsulatedStateStrategy`, `HandleStateStrategy`, `WfStateStoreMemory`, `hashWfHandle`, `resolveExpiresAt`, plus their types incl. `WfHandleHashOptions`, `WfPersistOptions`). Do NOT import these from `@wooksjs/event-wf` or `@prostojs/wf` directly — they are not direct dependencies of the app, and cross-package class identity (e.g. `StepRetriableError`) is not guaranteed. Exception for INSTALLING (still import from `@moostjs/event-wf`): an SSR build that keeps the wooks runtime external (vite.md SSR rule 4) must list `@wooksjs/event-wf` in the app's dependencies, at the version `@moostjs/event-wf` uses — else the built server fails at boot with module not found (pnpm strict layout).

```ts
import { Controller, Injectable, Moost } from 'moost'
import { MoostWf, Step, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'

interface TOrderCtx {
  orderId: string
  validated: boolean
  charged: boolean
}

@Injectable('FOR_EVENT')
@Controller()
class OrderCtrl {
  @WorkflowParam('context') ctx!: TOrderCtx
  @Workflow('process-order')
  @WorkflowSchema<TOrderCtx>(['validate', 'charge'])
  processOrder() {}
  @Step('validate') validate() {
    this.ctx.validated = true
  }
  @Step('charge') charge() {
    this.ctx.charged = true
  }
}

const app = new Moost()
const wf = new MoostWf()
app.adapter(wf)
app.registerControllers(OrderCtrl)
await app.init()
const result = await wf.start('process-order', {
  orderId: 'ORD-001',
  validated: false,
  charged: false,
})
```

## MoostWf

```ts
new MoostWf<T, IR>(opts?: WooksWf<T, IR> | TWooksWfOptions, debug?: boolean)
```

`TWooksWfOptions`: `onNotFound`, `logger`, `eventOptions`, `router`, `strictStepIds` (`true` = duplicate `@Step` id registration throws instead of warning).

Adapter name is `'workflow'`.

Methods beyond `start`/`resume`/`handleOutlet`:

- `wf.resolveSchemaId(id, { eventContext? })` → registered flow id `start()` would run (`'auth/login'` → `'/auth/login'`, `'user/42'` → `'/user/:id'`) or `undefined`. moost registers flows as `/${path}`, so `state.schemaId` starts with `/`; compare ids with `normalizeWfId()` (strips leading slashes; re-exported).
- `wf.mint({ wfid, context?, input?, state, ttl?, meta?, eventContext? })` → `{ token, inputRequired, expiresAt, output }` — headless start (no request) persisting the first pause like the trigger; `token` (`<strategy>.<handle>`) resumes through the trigger with the SAME `state` config. No outlet called (deliver the token yourself); `allow`/`resumeOnly`/`startOnly`/`block` NOT checked at mint, enforced on resume (list the flow in `resumeOnly` so the trigger can resume but never start it). `ttl` in **ms**. `expiresAt` caps every later pause of the same session (re-asked form, next step; an `EncapsulatedStateStrategy` token changes per pause but stays capped) → failed attempts never extend the link; a NEW token (renew / out-of-band / swap) gets its own lifetime.
- Run DI scope: every run releases its `FOR_EVENT` scope when it ends/pauses, WHOEVER starts it — `wf.start()`, `wf.getWfApp().start()/resume()`, `createOutletHandler(wf.getWfApp())`, `mintWfToken(wf.getWfApp())`; an outlet handler may be built before `new MoostWf(wooksWf)`. A run-option `cleanup` runs BEFORE the scope is released.

## Decorators & composables

### `@Step(path?)`

Method = step handler. Path = method name by default. Parametric paths resolve via Wooks router:

```ts
@Step('notify/:channel(email|sms)')
notify(@Param('channel') c: 'email' | 'sms') {}
// schema reference: { id: 'notify/email' }
```

### `@Workflow(path?)` + `@WorkflowSchema<T>(schema)`

Workflow entry. Effective schema ID = controller prefix + workflow path (e.g. `@Controller('admin')` + `@Workflow('order')` = `admin/order`).

### `@StepTTL(ttlMs)`

Set TTL for paused state when this step pauses — on BOTH pause paths: returning an `inputRequired` object and throwing a `StepRetriableError`/`requireInput()`. The adapter stamps `expires: Date.now() + ttlMs` on the signal (an `expires` already set on a thrown error is respected); the outlet trigger converts it back to `strategy.persist(state, { ttl })`.

### `WorkflowParam(name)` (param or property)

| name         | type                                                 |
| ------------ | ---------------------------------------------------- |
| `'context'`  | `T` — shared context                                 |
| `'input'`    | `I \| undefined` — from `start()`/`resume()`, over the item's inline `input` |
| `'stepId'`   | `string \| null` (null in entry)                     |
| `'schemaId'` | `string`, begins with `/`: `normalizeWfId()`     |
| `'indexes'`  | `number[]` — live position in nested schemas   |
| `'resume'`   | `boolean` (true when resuming)                       |
| `'state'`    | full `useWfState()` accessor object                  |

Property form requires `@Injectable('FOR_EVENT')`.

### `useWfState()`

Alternative to `@WorkflowParam`: returns `{ ctx<T>(), input<I>(), schemaId, stepId(), indexes(), resume }` — `schemaId` and `resume` are plain properties; `ctx`, `input`, `stepId`, `indexes` are functions you must call.

### `wfKind`

Event kind marker for workflow events.

## Schemas & flow control

### Linear

```ts
@WorkflowSchema(['build', 'test', 'publish'])
```

### Conditional

Function condition (type-safe) or string condition (serializable). String conditions use `new Function()` + `with(ctx)` — context props available directly: `'amount > 100'`.

```ts
@WorkflowSchema<TCtx>([
  'prepare',
  { condition: (ctx) => ctx.audienceSize > 0, id: 'request-approval' },
  { condition: 'approved', id: 'send-emails' },
])
```

### Loops

`while` with nested `steps`. `break` / `continue` accept function or string:

```ts
@WorkflowSchema<TCtx>([
  { while: 'running', steps: [
    'check-temperature',
    { break:    'temperature > safeLimit' },
    'process-batch',
    { continue: 'skipCooling' },
    'cool-down',
  ]},
  'shutdown',
])
```

### Nested sub-workflows (shared condition)

```ts
{ condition: (ctx) => ctx.size > 1000, steps: ['segment', 'schedule', 'warm-up'] }
```

### Inline input

```ts
@WorkflowSchema([
  { id: 'notify', input: { channel: 'email' } },
  { id: 'notify', input: { channel: 'sms' } },
])
```

The step reads it with `@WorkflowParam('input')`. The input of `start()`/`resume()` goes to the first step that runs: over an inline one two objects are merged (its keys win), anything else replaces it. A step that pauses on `if (!input)` never pauses with an inline input — test the field you wait for.

### Schema item forms

`TWorkflowSchema<T>` (exported from `@moostjs/event-wf`) is an array; each item is one of:

1. `'step-id'` — run unconditionally (step objects use `id`, NOT `step`)
2. `{ id, condition?, input? }` — step with optional condition / inline input
3. `{ steps: [...], condition? }` — nested group; `{ steps: [...], while: cond, maxRounds? }` — loop; more than `maxRounds` (default 10,000) rounds without a pause throw, so an endless loop fails instead of hanging the process
4. `{ break: cond }` / `{ continue: cond }` — loop control (only inside `steps`; in a group nested in the loop body they end only that group)

All conditions accept a `(ctx) => boolean | Promise<boolean>` function or a serializable string.

## Start / resume / TFlowOutput

```ts
wf.start<I>(schemaId, initialContext, opts?): Promise<TFlowOutput<T, unknown, IR>>
wf.resume<I>(state, opts?):                    Promise<TFlowOutput<T, unknown, IR>>
```

Opts bag (`TWfRunOptions`): `input?` (step input), `eventContext?` (parent ctx for composable inheritance, e.g. `current()` from an HTTP handler; the run still gets its OWN DI scope — `FOR_EVENT` instances are not shared with the parent, see [di.md#scopes](di.md#scopes)), `strategy?: { name }` (initial state strategy in named-registry mode).

`input` always goes in the opts bag: `wf.start('flow', ctx, { input: val })`, never `wf.start('flow', ctx, val)`.

`TFlowOutput` (exported from `@moostjs/event-wf`) is a discriminated union — switch on `finished` then `error`:

- **finished**: `{ finished: true, state, stepId }` — nothing else; no error/resume/retry.
- **paused** (step returned `{ inputRequired }`): `finished: false` + `inputRequired` + `resume(input)` + optional `expires`/`errorList`. No `error`.
- **failed** (step threw `StepRetriableError`): `finished: false` + `error` + `retry(input?)` + optional `inputRequired`/`expires`/`errorList`. No `resume`.

A resume re-enters exactly the paused step without re-checking its `condition` or the `condition`/`while` around it; do not pause inside one step for the next step's answer. There is NO `interrupt` or `break` field on any variant. `state` is `{ schemaId, context, indexes, meta? }` — plain JSON, safe to persist; pass it back to `wf.resume()`.

### Pause & resume

Return `{ inputRequired: ... }` from a step to pause (any truthy value — form schema, enum, …; under `handleOutlet` it must come from `outletHttp()` / `outletEmail()` / `outlet()`, anything else answers 500):

```ts
@Step('collect-address')
collectAddress(@WorkflowParam('context') ctx: TCtx, @WorkflowParam('input') input?: TAddr) {
  if (!input) return { inputRequired: { fields: ['street', 'city'] } }
  ctx.address = input
}
```

Resume:

```ts
if (!result.finished) await result.resume({ street: '123 Main St' })
// or cross-process:
const r2 = await wf.resume(savedState, { input: userInput })
```

**Expiration.** `@StepTTL(ms)` or return `{ inputRequired, expires: Date.now() + ttl }`. Informational — the engine does NOT enforce it; your app must reject stale resumes.

## Error handling

- **Regular `Error`** → rejects the promise (no retry, not captured in output).
- **`StepRetriableError`** → produces `finished: false` + `error` + `retry()`.
- An `Error` RETURNED by a step, or replied by a guard (`reply(new HttpError(403))`), counts as thrown: the flow never advances past a refused step; on the `@Workflow` method it refuses the run before the first step.

```ts
@Step('charge-card')
charge(@WorkflowParam('input') input?: TPayment) {
  try { processPayment(input) }
  catch (e) {
    throw new StepRetriableError(e as Error, [{ code: 'DECLINED' }], { type: 'payment-form' })
    // new StepRetriableError(originalError, errorList?, inputRequired?, expires?)
  }
}
```

Under `handleOutlet` leave the third argument out. The client gets `{ error, errorList, resendInput, wfs }` (token in the body or cookie as configured) and tries the failed step again with that token, with the same `input` only when `resendInput` is `true` (else an earlier step has used it); the text of the wrapped error goes to the client. For invalid form input re-pause with `outletHttp(form, { error })` instead of throwing.

| Scenario                | Use                                                     |
| ----------------------- | ------------------------------------------------------- |
| Bug, invalid config     | `Error`                                                 |
| External service down   | `StepRetriableError`                                    |
| User validation failure | `StepRetriableError` with `errorList` + `inputRequired` |
| Rate limit hit          | `StepRetriableError`; the caller waits, then retries (`expires` is when the run dies, not a delay) |

## Spies

```ts
const detach = wf.attachSpy((event, eventOutput, spyData, ms) => {
  console.log(`[${event}] step=${spyData.stepId} (${ms}ms)`)
})
```

Events: `workflow-start` / `workflow-end` / `workflow-interrupt` (fresh runs, eventOutput = schemaId), `resume-start` / `resume-end` / `resume-interrupt` (resumed runs use the `resume` base event, NOT `workflow`), `subflow-start` / `subflow-end` / `subflow-interrupt` (eventOutput = `''`), `step` (eventOutput = stepId, `ms` = step duration), `eval-condition-fn` / `eval-while-cond` / `eval-break-fn` / `eval-continue-fn` (eventOutput = `{ fn, result }`, `ms` = eval duration), `error` (non-retriable throw, eventOutput = error message). `ms` is present only on `step`/`eval-*`. The third arg is a `TFlowSpyData` snapshot (has `interrupt?`, no `resume`/`retry`).

## Outlets

Delivery channels for pause/resume. When a step pauses, an outlet delivers payload (HTTP response, email) and accepts the resume trigger.

### Signal helpers — return from step to pause + trigger outlet

```ts
outlet(name, data?)                      // generic
outletHttp(payload, context?)            // pause, reply over HTTP
outletEmail(target, template, context?)  // pause, trigger email
```

### State strategies

**Selection rule.** Any flow with real-world side effects (auth, credentials, money, permissions, invites) MUST use `HandleStateStrategy` — only it has server-side state (required for revocation and fail-closed semantics on unexpected errors). Use `EncapsulatedStateStrategy` only when every step is idempotent and replay-within-TTL is harmless.

**`EncapsulatedStateStrategy`** — encrypts state into a self-contained token (stateless).

```ts
new EncapsulatedStateStrategy({ secret: process.env.SECRET!, defaultTtl: 3_600_000 })
```

Pros: zero infra, scales horizontally. Cons: **stateless — cannot be invalidated** (`consume()` is a no-op alias for `retrieve()`; a copy of the token remains valid until TTL). The ciphertext changes when state mutates, so the response token differs from the request token on every state-mutating resume — clients must read the renewed `wfs` from each response. NOT for auth / password reset / invite accept / financial ops.

**`HandleStateStrategy`** — state server-side, token is a stable handle.

```ts
new HandleStateStrategy({
  store: new WfStateStoreMemory(), // or custom WfStateStore
  defaultTtl: 3_600_000,
  generateHandle: () => crypto.randomUUID(),
})
```

Pros: small tokens, server-side revocation, **fail-closed on unexpected errors** (the engine re-persists under the same handle only _after_ the step returns — an unexpected throw burns the handle). The `wfs` is minted on start and reused for the entire workflow run (engine passes `{ handle: token }` to `persist()`), so refresh / bookmark / lost-connection retry / magic-link reopen all keep working with the same URL token. Cons: needs persistent store in production (`WfStateStoreMemory` is dev-only — loses state on restart).

**Handle hashing (`hashHandles`).** `new HandleStateStrategy({ store, hashHandles: true })` stores each entry under `wfh1_` + SHA-256 of its handle instead of the handle (a store dump can't resume flows); `hashHandles: { secret }` (`WfHandleHashOptions`) → `wfk1_` + HMAC — use it with a guessable custom `generateHandle`. Off by default; turn it on for every DB-backed store.

- Revoke by handle: `await strategy.consume(handle)` on the issuing strategy — deletes the hashed key and, while the raw-key fallback is on, the raw key; no second copy of the secret. `handle` = the part of the `wfs` after the first `.` (the `<name>.` strategy prefix, see Named strategy registry; `default.` for a single strategy) — never pass the whole `wfs`.
- Without the strategy instance (separate process, DB job): `store.delete(hashWfHandle(handle, secret?))` with the same `secret` as `hashHandles`, and while the raw-key fallback is on also `store.delete(handle)` (a pre-hashing entry not resumed since still sits under the raw key, so the revoked link would still resume).
- Pre-hashing entries keep raw keys. Default generator → they keep resuming (the first resume reads the raw key once and moves the entry to the hashed key, or consumes it if the flow finishes; the handle stays valid). Custom `generateHandle` → needs `legacyHandle: (token) => boolean` (`rawFallback: true` alone throws). `rawFallback: false` disables the fallback. Give flows a TTL.
- Changing or removing the secret invalidates every open handle. Default handles are 22 URL-safe chars, not UUIDs — don't parse them.

**Expiry time.** `strategy.expiresAtFor?.({ ttl, expiresAt }, now?)` → epoch ms a persist with those options records, nothing persisted (show an invite's "valid until"); `0` = never; `undefined` = unknown (method is OPTIONAL on `WfStateStrategy` → call with `?.`; built-in subclass overriding `persist` → `undefined`) — never read `undefined` as "never", don't display it. Invalid `expiresAt` → `TypeError`. Built-ins also expose `defaultTtl`. `wf.mint()` already returns `expiresAt`. `resolveExpiresAt(options, defaultTtl, now?)` = the same rule for custom strategies, but returns `undefined` (not `0`) for unbounded.

**`WfStateStoreMemory`** — in-memory store for dev/testing. `WfStateStore` interface: `set`, `get`, `delete`, `getAndDelete` (one ATOMIC operation, e.g. Redis `GETDEL` — never `get` + `delete`), `cleanup?`.

All strategies implement `WfStateStrategy`: `persist(state, { ttl? }, { handle? }): token`, `retrieve(token)`, `consume(token)`. The `handle` override (third arg) is the hint for handle reuse; `HandleStateStrategy` honors it, `EncapsulatedStateStrategy` ignores it.

**Named strategy registry.** `state` accepts either a single `WfStateStrategy` (shortcut, auto-promoted under name `'default'`) or `{ strategies: Record<name, WfStateStrategy>, default: name | ((wfid, flowId) => name) }` (`flowId` = the registered flow id `wfid` resolved to). The active strategy name is embedded in the issued token as `<name>.<raw>`, so resume always picks the strategy that persisted the state — each strategy can have its own independent storage. Names must match `/^[A-Za-z0-9_-]+$/`.

**Swapping strategies mid-run.** A step can call `swapStrategy('kv')` (sugar for `useWfStrategy().swap('kv')`) to escalate from cheap encapsulated state to durable storage right before a long-running pause. The new name applies to the **next** pause — it travels back to the trigger via `output.inputRequired.stateStrategy` and prefixes the issued token. The composable only validates name format; the trigger validates existence at pause time and throws loudly on unknown names. `useWfStrategy().current()` reports the active name. Removed `useWfOutlet().getStateStrategy()` — use `useWfStrategy().current()` instead.

**Renewing the token.** In a step that raises the privilege of whoever holds the token (password set on an emailed invite, login, MFA passed) call `renewStateToken()` (sugar for `useWfStrategy().renewToken()`): the pause that ends the CURRENT request (this step's or a later one in the same run) is persisted under a FRESH handle; the token the run was resumed with (email, URL, history) then answers 410 `WF_EXPIRED`; the new one is delivered like any pause (body `wfs` / cookie) and re-used by later requests (until another renewal, a strategy swap or an out-of-band pause). No effect: `EncapsulatedStateStrategy` (tokens change anyway but old ones are NEVER invalidated — guard replays in the step), a run that finishes in the request, a start. A failed request discards the new-handle state; `restoreOnError` restores the OLD state under the OLD token. Throws outside a workflow run (so do `swapStrategy()` / `useWfStrategy().current()`). A run started inside the step (`wf.start(…, { eventContext: current() })`, `wf.mint()`) is ISOLATED: its strategy name, swaps, renewal, `@WorkflowParam(…)` / `useWfState()` / `useWfFinished()` / `useWfOutlet()` / `useWfStrategy()` all act on IT, never on the enclosing run; a nested run's `useWfFinished()` never sets the trigger's response; a run never overwrites the HTTP request's route params, nor its controller context (after-interceptors following `handleOutlet()` see the request's controller/method in `useControllerContext()`). HTTP composables still read through. `useWfStrategy().current()` throws in a run without a strategy name (a `wf.start()` without `strategy`). Your own `defineWook` composables holding per-run data are still cached by whichever context computed them first — derive per-run data from `useWfState()` inside them. Direct `start()`/`resume()` drivers: the paused output carries `output.inputRequired.renewStateToken === true` (on a copy — the step's own outlet object is never written) → persist under a fresh handle.

### Trigger handlers

**`wf.handleOutlet(config)`** — call inside an HTTP handler. Reads `wfid`/`wfs` from request, starts or resumes, dispatches pauses to outlets.

```ts
@Post('workflow')
async triggerWorkflow() {
  return this.wf.handleOutlet({
    state: strategy,
    outlets: [createHttpOutlet(), createEmailOutlet(sendFn)],
    allow: ['onboarding'],
    token: { read: ['body', 'query'], write: 'body', name: 'wfs' },
    initialContext: (body) => ({ email: body?.email }),
  })
}
```

**`createOutletHandler(wfApp)`** — pre-wired handler factory (wires `resolveSchemaId` too).

**Access control (`allow` / `resumeOnly` / `startOnly` / `block`)** — enforced on START and RESUME, judged on a registered flow id (not the caller's spelling): a START on the flow `wfid` RESOLVES to, a RESUME on the paused state's stored `schemaId` (the request is not resolved; a `wfid` sent with `wfs` is ignored). `block: ['admin']` refuses `'/admin'`, `'adm%69n'` and any `ignoreCase` casing; `block: ['user/42']` refuses the whole `user/:id` flow, every instance. `allow` fails closed: an entry must equal the registered id (the pattern for a parametric flow), `allow: []` admits NOTHING (omit `allow` for no restriction). A refused resume → 403 and the token is NOT consumed. `resumeOnly` flows (e.g. an invite started by `wf.mint()`) resume but never start: a start is refused even if `allow` lists them, a resume needs no `allow` entry, `block` wins. `startOnly` is the mirror: started here but never resumed (e.g. an invite issued on an admin route, its emailed link accepted only on the public trigger) — a resume is refused (403 `WF_FORBIDDEN`, `reason: 'not-allowed'`, token NOT consumed) even if `allow` lists it, a start needs no `allow` entry, `block` wins. Never resumable on the same trigger → only for flows whose first pause hands the token to another trigger, not one that asks the starter for more input on the same route. A flow in both `resumeOnly` and `startOnly` can be neither started nor resumed; `[]` = no effect. With lists set, a `wfid` resolving to no flow → 404. `handleOutlet` wires `resolveSchemaId`.

**Trigger config hooks** (all optional, on `handleOutlet` / `createOutletHandler` config): `around(run)` wraps access checks + `beforeResume` + start/resume + persist + delivery (`(run) => db.transaction(run)` → state row and step writes commit together; `run()` may be called again for retrying transactions, each run starts over; a FAILED request puts the consumed token back and undoes attempts counted in that DB → a failed attempt that must count pauses again, never fails the request); `beforeResume(state, { strategy })` on every resume after the lists admitted it, BEFORE the token is consumed — `strategy` = the token's `<name>.` prefix (`'default'` for a single strategy); throw to refuse (error propagates from `handleOutlet` unchanged, e.g. `HttpError(409, 'Already a member')`; token NOT consumed, stays usable); called once per run on the state as read before the token is taken (a concurrent resume that pauses again in between is unseen → checks that must hold when the step runs go in the step); treat `state` as read-only (in-memory store = the stored state itself); not called on start or for a gone token (410 `WF_EXPIRED`); `beforePersist(state, pause)` before a pause is persisted (throw = abort); `renderEnvelope(envelope, info)` maps every body the trigger answers with (pause envelope, finished value) — translate forms here with `useLocale()`, return a changed COPY (a cached form schema inside is shared by all requests); `restoreOnError: true | (error) => boolean` + `maxRestores` — opt-in: a resume failing after the token was consumed re-persists the pre-step state under the SAME token (context writes rolled back) so the client can retry. Without it the trigger stays fail-closed (see Token semantics). A failed request never forks a flow: a state it persisted under a NEW handle is discarded; token cookies are set only on success.

**Refusals are THROWN `HttpError`s with a `code`**: `WF_MISSING` / `WF_INVALID` (400), `WF_INVALID_TOKEN` / `WF_EXPIRED` (410), `WF_FORBIDDEN` (403, `params.reason` `'not-allowed' | 'blocked'`, `params.wfid` on start), `WF_NOT_FOUND` (404, `params.wfid`), `WF_UNKNOWN_OUTLET` (500, `params.outlet`). Text is in `body.message` (`body.error` = status text). They reach error interceptors (translate via `code`). Table: `WF_TRIGGER_ERRORS`, type `WfTriggerErrorCode` (re-exported).

**`createHttpOutlet(opts?)`** — HTTP outlet (pass payload as response). Optional `transform` callback.

**`createEmailOutlet(send)`** — delegates to a send function receiving `{ target, template, context, token }`.

### Token semantics

- **Stable session credential.** With `HandleStateStrategy` the `wfs` is minted on start, reused across every resume (engine re-persists under the same handle), and dies on finish or unexpected error. Each pause gets its own lifetime (step `expires` / `defaultTtl`, counted from that pause) so slow multi-step flows don't die midway — except under a LINK (a token delivered out of band, or from `wf.mint()`), whose pauses keep the expiry it was issued with (`defaultTtl` does not apply; a step `expires` / `@StepTTL` can only shorten it). A FRESH handle (old token → 410) instead: after a strategy swap, for an out-of-band pause, after `renewStateToken()`. With `EncapsulatedStateStrategy` the ciphertext rotates on every state-mutating persist — clients must always read the renewed `wfs` from the response.
- **`consume()` as concurrent-resume mutex**: every resume calls `strategy.consume(token)` atomically before the step. Two tabs racing the same `wfs`: one wins, the other gets a thrown `HttpError` **410 Gone** with `code: 'WF_EXPIRED'` (`message: 'Invalid or expired workflow state'`). After the winner re-persists, the loser's _next_ attempt succeeds — the token is alive again.
- **The token cookie and a start.** With `token.write: 'cookie'`, `{ wfid, input }` on a run that is still open shows its waiting step again and drops `input`: that is start data. Send an answer without `wfid`. Only a start whose step failed with a `StepRetriableError` on that input takes it again.
- **Fail-closed** (default; opt out per error with `restoreOnError`): consume fires before the step; re-persist happens only after the step returns. An unexpected throw during resume skips re-persist, the handle is gone, user must restart. Handle expected failures (wrong password, invalid input, rate limit) by returning an outlet signal instead of throwing; the engine re-persists under the same handle on the re-pause, so the same `wfs` keeps working.
- **Replay protection at workflow layer, not transport.** The record advances after each successful step — a replayed token resumes from the current step, not a previous one. Steps with non-idempotent side effects should guard themselves (idempotency keys, advance counters), not rely on token rotation.
- **`tokenDelivery`** on `WfOutlet`: `'caller'` (default for `createHttpOutlet`) merges token into HTTP response; `'out-of-band'` (default for `createEmailOutlet`) suppresses body/cookie write so the HTTP caller doesn't receive the token, and ALWAYS persists that pause under a fresh handle: after a resume the caller holds the incoming token, which never continues the recipient's run — `HandleStateStrategy`: 410 `WF_EXPIRED`; `EncapsulatedStateStrategy`: cannot be invalidated, still replays the state from BEFORE the step (more emails possible, never the recipient's state). `token.write: 'cookie'`: a resume that pauses out of band or finishes expires the cookie holding exactly the resumed token (success only); a token that came ONLY from the cookie counts as ABSENT when the lists refuse its flow here (nothing else sent → 400 `WF_MISSING`) or, with `wfid`, when it is dead (`WF_EXPIRED` / `WF_INVALID_TOKEN`) or its run was started with another `wfid` (`approve/9` never resumes a paused `approve/7`) — the ignored run is not consumed; a RESUME with a dead cookie → 410, cookie untouched (double submits keep the live token); body/query tokens are never ignored. Send `wfid` only to start; a client resuming through the cookie by sending `wfid` (e.g. `@atscript/vue-wf` `start()` with cookie transport — how a reload resumes) forks a NEW run if another request of the same run is in flight (its token is consumed at that moment) — same browser and principal, so not a bypass; clients must not start while a request of the run is in flight. A request without `wfid` goes to the run the cookie holds NOW (`approve/7` and `approve/9` in two tabs: a submit in the first reaches 9): pages open side by side need the body token (default) or a trigger with its own `token.name` per flow. Distinct `token.name` per cookie trigger that does not share `state`. The waiting ("check your inbox") page cannot continue the run: a Resend there = start a NEW run (the earlier link stays valid until expiry unless the app revokes it with `strategy.consume(handle)`); no polling of the run from it; type-in codes → in-band `outletHttp` pause whose step sends the code itself. Only the holder of the LATEST link can resume (and re-send) from it. Custom `start()`/`resume()` drivers that re-use handles must mint a fresh one for any pause they deliver out of band (`WfPauseRequest` has no out-of-band flag). Custom outlets whose resumer is a different principal than the HTTP caller (SMS, Slack, webhook) MUST declare `'out-of-band'` — otherwise it's a privilege escalation vector.

### Outlet composables

- **`useWfOutlet()`** — `getOutlets()`, `getOutlet(name)`. The active strategy name comes from `useWfStrategy().current()`.
- **`useWfStrategy()`** — `current(): string` (active strategy name) / `swap(name)` (apply to next pause) / `renewToken()` (fresh token for the pause ending this request). `swapStrategy(name)` / `renewStateToken()` are sugar for `swap` / `renewToken`.
- **`useWfFinished()`** — `.set({ type: 'redirect', value: '/dashboard' })` / `.set({ type: 'data', value, status })` / `.get(): WfFinishedResponse | undefined`.

### Outlet types — usage rules

All exported from `@moostjs/event-wf` (do not import from `@wooksjs/event-wf` / `@prostojs/wf`):

- **`WfOutletTriggerConfig`** (the `handleOutlet` arg): `state` (strategy or named registry — required), `outlets: WfOutlet[]` (required), `allow?`/`block?` (flow-id white/blacklist on start AND resume; omitted `allow` = no restriction, `allow: []` = NOTHING allowed), `resumeOnly?` (resumed, never started; see Access control), `startOnly?` (started, never resumed; see Access control), `token?: WfOutletTokenConfig`, `wfidName?` (default `'wfid'`), `initialContext?: (body, wfid, flowId) => ctx`, `onFinished?: ({ context, schemaId }) => response`, `beforeResume?: (state, { strategy }) => void | Promise<void>` (see Trigger config hooks).
- **`WfOutletTokenConfig`**: `read` (default `['body','query','cookie']`), `write` (`'body'` default | `'cookie'`), `name` (default `'wfs'`).
- **`WfOutlet`** (implement for custom channels): `name`, optional `tokenDelivery: 'caller' | 'out-of-band'` (default `'caller'`), `deliver(req, token)` returning `WfOutletResult | void`. `WfOutletResult` carries `response`/`status`/`headers`/`cookies`; return `void` for out-of-band channels.
- **`WfOutletRequest`** (what `deliver` receives, what `outlet()` produces): `{ outlet, payload?, target?, template?, context? }`. `WfPauseRequest` = same + `stateStrategy?` (set when a step swapped strategy).
- **`WfStateStrategy`** (implement for custom persistence): `persist(state, { ttl? }, { handle? })` → token, `retrieve(token)`, `consume(token)` (atomic retrieve+invalidate — used as concurrent-resume mutex). The `handle` override is the hint to reuse a storage key so `wfs` stays stable; `HandleStateStrategy` honors it, `EncapsulatedStateStrategy` ignores it.
- **`WfStateStore`** (backend for `HandleStateStrategy`): `set(handle, state, expiresAt?)`, `get`, `delete`, `getAndDelete`, optional `cleanup()`. `WfState` is the persisted flow-state record.
- **`WfFinishedResponse`** (set via `useWfFinished().set(...)`): `{ type: 'redirect' | 'data', value, status?, cookies? }`.
- **`WfOutletTriggerDeps`** (`{ start, resume }` callbacks): only needed with the low-level `handleWfOutletRequest(config, deps)`; `wf.handleOutlet()` / `createOutletHandler()` supply it for you.

### Full outlet example

```ts
@Injectable('FOR_EVENT')
@Controller('onboarding')
class OnboardingWf {
  @WorkflowParam('context') ctx!: TOnboardingCtx
  @Workflow('signup')
  @WorkflowSchema(['collect-email', 'verify', 'welcome'])
  signup() {}

  @Step('collect-email')
  collectEmail(@WorkflowParam('input') input?: { email: string }) {
    if (!input) return outletHttp({ fields: ['email'] })
    this.ctx.email = input.email
  }
  @Step('verify')
  @StepTTL(60 * 60 * 1000)
  verify(@WorkflowParam('input') input?: { confirmed?: boolean }) {
    if (input?.confirmed) return // the page behind the emailed link posts { wfs, input: { confirmed: true } }
    return outletEmail(this.ctx.email, 'verify-email')
  }
  @Step('welcome')
  welcome() {
    useWfFinished().set({ type: 'redirect', value: '/dashboard' })
  }
}

@Controller('api')
class ApiController {
  constructor(private wf: MoostWf) {}
  @Post('onboarding')
  async handle() {
    return this.wf.handleOutlet({
      allow: ['onboarding/signup'],
      // Security-sensitive — HandleStateStrategy gives server-side state, revocation, and fail-closed semantics.
      state: new HandleStateStrategy({ store: redisStore }),
      outlets: [createHttpOutlet(), createEmailOutlet(sendMail)],
    })
  }
}
```

## Integration (HTTP / CLI)

Inject `MoostWf` via constructor DI.

```ts
@Controller('tickets')
class TicketController {
  constructor(private wf: MoostWf<TTicketCtx>, private runs: PausedRuns) {} // PausedRuns: your own table
  @Post('') async create(@Body() body: { description: string }) {
    const ticketId = generateId()
    const result = await this.wf.start('support-ticket', { ticketId, description: body.description, status: 'new' })
    if (!result.finished) await this.runs.save(ticketId, result.state)
    return { ticketId, finished: result.finished }
  }
  @Post(':id/resume') async resume(@Param('id') id: string, @Body() input: TTicketInput) {
    const result = await this.wf.resume(await this.runs.take(id), { input }) // check here that the user may do this
    if (!result.finished) await this.runs.save(id, result.state)
    return { ticketId: id, finished: result.finished }
  }
}
```

Never send `result.state` to the client and resume what comes back: it holds the whole context and the position, and a client can change both. Keep it on the server under an id, or use `handleOutlet` with a state strategy (token only).

Standard Moost features work on steps (interceptors, pipes, DI).

## Gotchas

- `@WorkflowParam('resume')` is a **boolean**, not a function. Resume _function_ is on `TFlowOutput`.
- Regular errors reject the promise (not captured in output). Only `StepRetriableError` produces `finished: false` + `retry()`.
- `expires` is informational — engine doesn't enforce.
- `result.resume` / `result.retry` are in-process closures (re-enter the engine with a fresh event context, equivalent to `wf.resume(result.state, { input })`). Across process boundaries, serialize `result.state` and call `wf.resume()`.
- Duplicate `@Step` ids warn and the FIRST registration wins by default; set `strictStepIds: true` (e.g. in CI) to fail loudly.
- `MoostWf.start` / `.resume` take an opts bag (`{ input, eventContext, strategy }`). Calling with a positional `input` arg silently passes the value as the opts object — the step will read `undefined` for input. Always wrap: `{ input }`.
- String conditions use `new Function()` + `with(ctx)`; only context props are in scope.
- Step IDs are router paths: `'process/items'` = two segments.
- Adapter name is `'workflow'` (`wf.name === 'workflow'`).
- `@Workflow` entry method body should be empty — all logic in steps.
- Controllers holding per-workflow state MUST be `@Injectable('FOR_EVENT')`; otherwise class properties leak between concurrent workflows.
- `app.init()` must complete before calling `wf.start()` — steps are registered during init.
- `state` object is plain JSON — safe to serialize/store.

## See also

- [event-http.md](./event-http.md) — HTTP handlers that trigger/resume workflows (outlet endpoints)
- [interceptors.md](./interceptors.md) — cross-cutting concerns around steps and workflow entry
- [di.md](./di.md) — `FOR_EVENT` scoping for per-workflow controller state
