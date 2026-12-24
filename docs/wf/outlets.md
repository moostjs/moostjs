# Outlets

Outlets extend the pause/resume model with **state persistence** and **delivery channels**. Instead of manually serializing workflow state and building resume endpoints, outlets handle the full cycle: persist paused state into a token, deliver that token to the user (via HTTP response or email), and resume the workflow when the token comes back.

This is ideal for multi-step HTTP flows — login, registration, password recovery, checkout — where each step collects user input through a form, email link, or API call.

## How Outlets Work

1. A step pauses by returning an **outlet signal** (`outletHttp(...)` or `outletEmail(...)`)
2. The outlet handler **persists** the workflow state into a token (encrypted or server-stored)
3. The appropriate **outlet delivers** the token — HTTP outlet returns it in the response body, email outlet sends it in a link
4. The user **resumes** by sending the token back (in a form submission, query param, or cookie)
5. The outlet handler **retrieves** the state from the token and resumes the workflow

All of this is orchestrated by a single method: `moostWf.handleOutlet(config)`.

## Setup

Install or update the required packages:

```bash
pnpm add @moostjs/event-wf@latest
```

The outlet APIs come from the underlying packages (`@prostojs/wf` and `@wooksjs/event-wf`), but everything is re-exported from `@moostjs/event-wf` — you only need one import source, and you don't install those packages yourself. The exception is an SSR build that keeps the wooks runtime external: then `@wooksjs/event-wf` must be in your app's dependencies, at the version `@moostjs/event-wf` uses ([one instance, runtime external](/webapp/vite#keep-consumers-on-the-same-side-as-the-shared-packages)).

## Quick Example

A login flow with an HTTP outlet that serves forms and collects user input:

```ts
import { Controller, Injectable } from 'moost'
import { Post } from '@moostjs/event-http'
import {
  MoostWf,
  Workflow, WorkflowSchema, Step, WorkflowParam,
  outletHttp, useWfFinished,
  createHttpOutlet, HandleStateStrategy, WfStateStoreMemory,
} from '@moostjs/event-wf'

// Login is security-sensitive — use HandleStateStrategy for server-side state + fail-closed semantics. // [!code focus]
// Swap WfStateStoreMemory for a Redis/database-backed WfStateStore in production. // [!code focus]
const state = new HandleStateStrategy({ store: new WfStateStoreMemory() }) // [!code focus]

const httpOutlet = createHttpOutlet() // [!code focus]

@Injectable()
@Controller('auth')
class AuthController {
  constructor(private wf: MoostWf) {}

  @Post('flow')
  async flow() {
    return this.wf.handleOutlet({ // [!code focus]
      allow: ['auth/login'], // [!code focus]
      state, // [!code focus]
      outlets: [httpOutlet], // [!code focus]
    }) // [!code focus]
  }

  // controller prefix 'auth' + workflow path 'login' = schema ID 'auth/login'
  @Workflow('login')
  @WorkflowSchema(['credentials', 'create-session'])
  loginFlow() {}

  @Step('credentials')
  async credentials(
    @WorkflowParam('context') ctx: any,
    @WorkflowParam('input') input?: { username: string; password: string },
  ) {
    if (input) {
      ctx.userId = await verifyCredentials(input.username, input.password)
      return
    }
    return outletHttp({ type: 'login-form', fields: ['username', 'password'] }) // [!code focus]
  }

  @Step('create-session')
  async createSession(@WorkflowParam('context') ctx: any) {
    const session = await createUserSession(ctx.userId)
    useWfFinished().set({ // [!code focus]
      type: 'redirect',
      value: '/dashboard',
      cookies: { sid: { value: session.id, options: { httpOnly: true } } },
    })
  }
}
```

**What happens at runtime:**

1. Client sends `POST /auth/flow` with `{ "wfid": "auth/login" }`
2. Workflow starts → `credentials` step returns `outletHttp(...)` → workflow pauses
3. State is persisted by the strategy (server-side row for `HandleStateStrategy`, encrypted blob for `EncapsulatedStateStrategy`) → HTTP outlet returns the form payload + token (`wfs`) in the response
4. Client renders the form, user fills it in, sends `POST /auth/flow` with `{ "wfs": "<token>", "input": { "username": "...", "password": "..." } }` — step input must be nested under the `input` key
5. The trigger reads the paused state to check it against `allow`, then takes it with `consume()` (atomic mutex against concurrent resumes) → workflow resumes at `credentials` with input → `create-session` runs → workflow finishes
6. Response includes the redirect and session cookie from `useWfFinished()`

## The `handleOutlet` Method

`MoostWf.handleOutlet(config)` is the single entry point for outlet-driven workflows. Call it from any HTTP handler — it reads `wfid` and `wfs` from the request, starts or resumes the workflow, and returns the result.

```ts
@Post('flow')
async flow() {
  return this.wf.handleOutlet({
    allow: ['auth/login', 'auth/recovery'],  // which workflows are allowed
    state: stateStrategy,                     // how to persist/retrieve paused state
    outlets: [httpOutlet, emailOutlet],       // delivery channels
  })
}
```

It routes through `MoostWf.start()` and `resume()` internally, so all Moost DI, interceptors, and pipes work normally in your workflow steps.

### Access control and refusals

`allow` and `block` are enforced when a workflow is **started and when it is resumed**, and they are judged on a registered flow ID, not on how the caller spelled `wfid`. A start is judged on the flow its `wfid` resolves to (`MoostWf.resolveSchemaId()`): `block: ['admin']` also refuses `'/admin'` or `'adm%69n'`. A resume is judged on the flow the paused state belongs to (its stored `schemaId`); the request is not resolved, and a `wfid` sent along with `wfs` is ignored. An `allow` entry must equal the registered ID (for a parametric flow, its pattern). `allow: []` admits nothing — omit `allow` for no restriction. A refused resume answers `403` and does not consume the token.

`resumeOnly` lists flows that may be **resumed but never started** through this trigger, for example an invite an admin starts with [`wf.mint()`](/wf/api#mint-options) and the user resumes from an emailed link. A start of a listed flow is refused even when `allow` also lists it, and a resume is admitted without an `allow` entry. `block` wins over both. The full matching rules are in the wooks guide: [Access Control](https://wooks.moost.org/wf/outlets.html#access-control).

`startOnly` is the mirror: flows that may be **started but never resumed** through this trigger, for example an invite an admin starts on a protected route whose emailed link is accepted only on the public trigger. A resume of a listed flow is refused even when `allow` also lists it, and the token is not consumed, so it still works on the trigger that admits it; a start is admitted without an `allow` entry. `block` wins over both, and a flow listed in both `resumeOnly` and `startOnly` can be neither started nor resumed. A `startOnly` flow can never be resumed through the same trigger, so it fits flows whose first pause hands the token to another trigger; a flow that asks the starter for more input on the same route would be refused there.

The trigger **throws** its refusals as `HttpError`s with a `code` and an English `message`, so they reach your error interceptors and can be translated by code:

| `code` | Status | When |
|---|---|---|
| `WF_MISSING` | 400 | neither `wfs` nor `wfid` was sent (a cookie token of a flow refused on this trigger counts as absent) |
| `WF_INVALID` | 400 | `wfid` is not a valid workflow ID |
| `WF_INVALID_TOKEN` | 410 | the token is malformed or names no configured strategy |
| `WF_EXPIRED` | 410 | the token's state is gone: expired, already used, or never existed |
| `WF_FORBIDDEN` | 403 | `allow` / `resumeOnly` / `startOnly` / `block` refuses the flow (`params.reason`: `'not-allowed'` or `'blocked'`) |
| `WF_NOT_FOUND` | 404 | with `allow` / `resumeOnly` / `startOnly` / `block` set, `wfid` resolves to no flow |
| `WF_UNKNOWN_OUTLET` | 500 | a step paused on an outlet the trigger does not have |

The table is exported as `WF_TRIGGER_ERRORS` (type `WfTriggerErrorCode`) from `@moostjs/event-wf`.

### Refusing a resume with `beforeResume`

The access lists judge only the flow. For a check that depends on the paused state, pass `beforeResume(state, { strategy })`. It is called on every resume, inside `around`, after the access lists admitted the token and **before** the token is consumed. `state` is the paused state the token points at; `strategy` is the name of the strategy that holds it (the token's `<name>.` prefix, `'default'` with a single strategy). Throw to refuse: the error propagates from `handleOutlet()` unchanged (to your error interceptors, like the trigger's own refusals), nothing runs, and the token is not consumed, so it stays usable.

```ts
import { HttpError } from '@moostjs/event-http'

@Post('invites/accept')
async acceptInvite() {
  return this.wf.handleOutlet({
    // ...
    resumeOnly: ['invite'],
    beforeResume: async (state, { strategy }) => {
      // on this route, only tokens kept in the server-side 'store' strategy may resume
      if (strategy !== 'store') {
        throw new HttpError(403, 'Open the link from your invitation email')
      }
      const { teamId, email } = state.context as { teamId: string; email: string }
      if (await this.teams.hasMember(teamId, email)) {
        throw new HttpError(409, 'Already a member')
      }
    },
  })
}
```

- It is called once per run, on the state as read **before** the token is taken: a concurrent resume of the same token that pauses again in between is not seen. A check that must hold when the step runs belongs in the step.
- Treat `state` as read-only: on an in-memory store it is the stored state itself, so a change would be resumed.
- It is not called on a start, nor for a token whose state is gone (410 `WF_EXPIRED`).
- Like the access lists, it makes every resume read the state with `strategy.retrieve()` before consuming it, so a custom strategy's `retrieve()` must not invalidate the token.

### Configuration

The full `WfOutletTriggerConfig` interface:

| Field | Type | Description |
|-------|------|-------------|
| `allow` | `string[]` | Whitelist of workflow IDs that can be started **or resumed**, matched against the registered flow ID (the pattern for a parametric flow). Omitted = no restriction; **`[]` = nothing allowed** |
| `resumeOnly` | `string[]` | Workflow IDs that can be resumed but never started here; no `allow` entry needed |
| `startOnly` | `string[]` | Workflow IDs that can be started but never resumed here; no `allow` entry needed |
| `block` | `string[]` | Blacklist of workflow IDs, on start and resume; wins over `allow`, `resumeOnly` and `startOnly` |
| `state` | `WfStateStrategy \| { strategies: Record<string, WfStateStrategy>, default: string \| ((wfid, flowId) => string) }` | State persistence strategy (required). See [State Strategies](#state-strategies) below. |
| `outlets` | `WfOutlet[]` | Registered delivery channels (required) |
| `token` | `WfOutletTokenConfig` | Token read/write/naming configuration |
| `wfidName` | `string` | Request parameter name for workflow ID (default: `'wfid'`) |
| `initialContext` | `(body, wfid, flowId) => unknown` | Factory for initial workflow context (`flowId` = the registered flow ID `wfid` resolved to) |
| `onFinished` | `(ctx) => unknown` | Override the completion response |
| `restoreOnError` | `boolean \| ((error) => boolean)` | Opt-in: when a resume fails after the token was consumed, re-persist the pre-step state under the same token so it can be retried (at most `maxRestores` times). Rolls back what the step wrote to the context |
| `maxRestores` | `number` | Limit for `restoreOnError` restores of one token |
| `around` | `(run) => Promise<unknown>` | Wraps the access checks, `beforeResume`, start/resume, persist and delivery — e.g. `(run) => db.transaction(run)` to put the state row and the steps' writes in one transaction. `run()` may be called again (retrying transactions). A failed request puts the consumed token back and undoes an attempt it counted in that database: pause again for a failed attempt that must count |
| `beforeResume` | `(state, { strategy }) => void \| Promise<void>` | Called on a resume after the access lists admitted it, before the token is consumed; throw to refuse (the token stays usable) — see [Refusing a resume](#refusing-a-resume-with-beforeresume) |
| `beforePersist` | `(state, pause) => void \| Promise<void>` | Called with a paused state right before it is persisted; throw to abort |
| `renderEnvelope` | `(envelope, info) => unknown` | Maps every body the trigger answers with (pause envelope, finished value), per request — the hook for translating workflow forms (read the locale with `useLocale()`). Return a changed copy: parts of the envelope, such as a cached form schema, may be shared by all requests |

### Token Configuration

Control where the state token is read from and written to:

```ts
this.wf.handleOutlet({
  // ...
  token: {
    read: ['body', 'query', 'cookie'],  // where to look for the token (default: all three)
    write: 'body',                       // where to write the token in the response (default: 'body')
    name: 'wfs',                         // parameter name (default: 'wfs')
  },
})
```

### Token Stability & Resume Semantics

The `wfs` token is a **workflow session credential**, not a per-step single-use token. With `HandleStateStrategy` it is minted on start and reused on every resume (the engine re-persists under the same handle), so a single `wfs` survives browser refresh, bookmark-and-resume, magic-link reopen on a different device, and lost-connection retry across the entire workflow run. A pause gets a **new** token instead after a strategy swap, when it is delivered [out of band](#out-of-band-outlets), and after a step called [`renewStateToken()`](#renewing-the-token).

Each pause gets its own lifetime (the step's `expires`, else the strategy's `defaultTtl`), counted from that pause, so a slow multi-step flow does not expire midway. A link is the exception: a token delivered out of band (an emailed recovery link or invitation) or one from [`wf.mint()`](/wf/api#mint-options) has a fixed expiry. Every pause under it keeps the expiry it was issued with, whatever `defaultTtl` is, and a step's `expires`, such as `@StepTTL`, can only shorten it. An email sent again carries a new token with its own lifetime. To give the pages behind the link more time than the link itself, call [`renewStateToken()`](#renewing-the-token) in the step that accepted it.

Every resume still calls `strategy.consume(token)` atomically **before** the step runs — but only as a brief mutex against concurrent resumes. Two tabs racing the same `wfs`: one wins, the other gets HTTP **410 Gone** (`code: 'WF_EXPIRED'`, `message: 'Invalid or expired workflow state'`). After the winner re-persists under the same handle, the loser's next attempt succeeds.

With `EncapsulatedStateStrategy` the token IS the state — `consume()` is a stateless no-op, and a copy of the token remains valid for the full TTL. Because the ciphertext is a function of the (now-advanced) state, the response token differs from the request token on every state-mutating resume, so clients on this strategy must always read the renewed `wfs` from each response.

**Fail-closed on unexpected errors.** The engine re-persists under the same handle only **after** the step returns. An unexpected throw during resume skips that re-persist — the handle is gone and the user must restart the workflow. This is the security-preferred behavior (no lingering replayable token after a failed attempt). For expected validation failures (wrong password, invalid input, rate limit), return an outlet signal from the step handler instead of throwing — the engine re-persists under the same handle on the re-pause, and the same `wfs` keeps working. To let clients retry after an unexpected failure (a database timeout, say), opt in with [`restoreOnError`](#configuration): the pre-step state is re-persisted under the same token.

**Replay protection.** It does not rely on single-use rotation at the transport layer: the workflow record itself advances after each successful step, so a replayed token resumes from the current step, not a previous one — there is no way to re-execute a past step via the token. Steps with non-idempotent side effects should still guard themselves at the step layer (idempotency keys in the form payload, advance counters, etc.); do not rely on token rotation for replay safety. Rotation does matter when a copy of the token stays behind while its holder gains privileges, for example an emailed invitation link after the invitee set a password: [renew the token](#renewing-the-token) in that step.

### Out-of-Band Outlets

An outlet's `tokenDelivery` field controls whether the `wfs` token is returned to the HTTP caller or delivered through the outlet's own channel:

- `tokenDelivery: 'caller'` (default for `createHttpOutlet()`) — token is merged into the HTTP response body or cookie per `token.write`.
- `tokenDelivery: 'out-of-band'` (default for `createEmailOutlet()`) — token is NOT returned to the caller; the outlet delivers it via its own channel (email link, SMS, etc.).

Any custom outlet whose resumer is a different principal than the HTTP caller MUST declare `'out-of-band'`, otherwise the caller receives a token they shouldn't have — a privilege escalation vector.

An out-of-band pause always gets a **new** token, even when the trigger would otherwise re-use the incoming one.

For example, an admin fills an invitation form and submits it with their own `wfs`, so the run pauses on the email outlet. The invitee gets a fresh token, and the admin cannot continue the invitee's run:

- With `HandleStateStrategy`, the admin's token stops working (410 `WF_EXPIRED`).
- With `EncapsulatedStateStrategy`, the admin's token cannot be invalidated. It still replays the state from before the submit, so it can send more emails, but it never reaches the invitee's state.
- With `token.write: 'cookie'`, the trigger also expires the admin's token cookie (when it holds exactly the resumed token), so that browser can start a new run. It does the same when a resume finishes the run. A token that came only from the cookie counts as absent when the access lists refuse its flow on this trigger, and, on a request with `wfid`, when it is dead or its run was started with another `wfid`: `{ wfid: 'recover' }` starts `recover` while the browser still holds the cookie of a paused `login`, and `approve/9` starts its own run next to a paused `approve/7`. The run behind an ignored token is not consumed. A resume with a dead cookie gets 410, and its cookie is left alone. Send `wfid` only to start. A client that resumes through the cookie by sending `wfid` forks a **new** run if another request of the same run is in flight, because that request has consumed the token. `@atscript/vue-wf` `start()` does this with cookie transport to resume after a reload. It is the same browser and principal, so nothing is bypassed, but clients should not start while a request of the run is in flight. A browser holds one cookie per `token.name`, so a request without `wfid` goes to the run the cookie holds **now**: with `approve/7` and `approve/9` open in two tabs, a submit in the first tab reaches 9. Pages that can be open side by side need the body token (the default), or a trigger with its own `token.name` for each flow. Give each cookie trigger that does not share `state` its own `token.name`. The full rules are in the wooks guide: [Token Configuration](https://wooks.moost.org/wf/outlets.html#token-configuration).

#### What the waiting page cannot do

After the resume that sends the email, the page that made the request holds a spent token. Anything that relies on that page continuing the run gets 410:

- A **Resend** button on the "check your inbox" page that resumes the same run. Start a new run instead. The earlier link stays valid until it expires, unless your app records the token it sent and revokes it with `strategy.consume(handle)` (the part after the first `.`).
- **Polling** the run for completion from the waiting page. Poll your own app state instead, for example a record the last step writes.
- **Typing an emailed code** into the same page. Pause on an in-band `outletHttp` form instead, and send the code from that step with your own mailer, so the page keeps its token.

Only the holder of the latest link can resume from it, re-sends included. When a resume with the emailed token pauses on the email outlet again, a new link goes out and the one just used stops working.

## State Strategies

A state strategy controls how paused workflow state is persisted and retrieved. Two strategies are provided.

::: danger Selection rule
If the flow has any real-world side effect (auth, credentials, money, permissions, invites), use **`HandleStateStrategy`**. It is the only strategy with server-side state — required for revocation, fail-closed semantics on unexpected errors, and a stable resume URL across the entire workflow. Use **`EncapsulatedStateStrategy`** only when every step is idempotent and replay-within-TTL is harmless.
:::

### EncapsulatedStateStrategy

Encrypts the entire workflow state into the token itself using AES-256-GCM. No server-side storage needed — the token is self-contained.

```ts
import { EncapsulatedStateStrategy } from '@moostjs/event-wf'

const state = new EncapsulatedStateStrategy({
  secret: process.env.WF_SECRET!, // must be exactly 32 bytes (64-char hex string)
  defaultTtl: 30 * 60 * 1000,    // optional: default expiration (30 minutes)
})
```

**Pros:** Zero infrastructure, horizontally scalable, no cleanup needed.

**Cons:** Tokens are larger (they contain the full state, padded to steps of 256 bytes, so a large state in a cookie can reach the browser's limit of 4096 bytes), their length can still show that something was added to the state, they cannot be revoked server-side, and — most importantly — **the token cannot be invalidated**. `consume()` is a no-op alias for `retrieve()`, so any copy of the token (forwarded email link, logged URL, browser history) remains valid for the full TTL. The token does rotate on every state-mutating resume (the ciphertext changes with the state), but the previous token stays valid until it expires. Do not use for auth, password reset, invite accept, financial operations, or anything else where replay within the TTL window is a problem.

### HandleStateStrategy

Stores state server-side with an opaque handle as the token. Requires a `WfStateStore` implementation. **Required for security-sensitive flows.**

```ts
import { HandleStateStrategy, WfStateStoreMemory } from '@moostjs/event-wf'

// In-memory store (for development/testing)
const store = new WfStateStoreMemory()

const state = new HandleStateStrategy({
  store,
  defaultTtl: 30 * 60 * 1000,
  generateHandle: () => crypto.randomUUID(), // optional custom handle generator
})
```

**Pros:** Small tokens, server-side revocation, and **fail-closed on unexpected errors** — `consume()` runs atomically before the step (acting as a mutex against concurrent resumes), and the engine re-persists under the same handle only after the step returns. If the step throws unexpectedly, the handle is gone and the workflow cannot be resumed without restart. The `wfs` itself stays stable across normal resumes (refresh, bookmark, magic-link reopen all keep working).

**Cons:** Requires a persistent store in production. In-memory `WfStateStoreMemory` is for dev/testing only — it loses state on restart and does not survive across replicas.

#### Custom Store

Implement `WfStateStore` to use your own database:

```ts
import type { WfStateStore, WfState } from '@moostjs/event-wf'

class RedisStateStore implements WfStateStore {
  constructor(private redis: RedisClient) {}

  async set(handle: string, state: WfState, expiresAt?: number) {
    const ttl = expiresAt ? Math.ceil((expiresAt - Date.now()) / 1000) : 0
    await this.redis.set(`wf:${handle}`, JSON.stringify(state), ttl ? { EX: ttl } : {})
  }

  async get(handle: string) {
    const data = await this.redis.get(`wf:${handle}`)
    return data ? { state: JSON.parse(data) } : null
  }

  async delete(handle: string) {
    await this.redis.del(`wf:${handle}`)
  }

  async getAndDelete(handle: string) {
    const data = await this.redis.getDel(`wf:${handle}`) // one atomic command
    return data ? { state: JSON.parse(data) } : null
  }
}
```

`getAndDelete()` must read and delete in one atomic operation (`GETDEL` in Redis, `DELETE … RETURNING` in SQL, `findOneAndDelete` in MongoDB). With a read and a separate delete, two requests can resume the same state, or one of them deletes the state the other has just stored under the same handle.

#### Hashing Handles

By default the store key is the handle the client holds, so anyone who can read the store (a database dump, a backup) can resume every open flow. Turn on `hashHandles` to store each entry under a hash of its handle instead:

```ts
import { HandleStateStrategy } from '@moostjs/event-wf'

const state = new HandleStateStrategy({ store, hashHandles: true })
// keyed hash: hashHandles: { secret: process.env.WF_HANDLE_SECRET! }
```

- **`true`** — store keys are `wfh1_` + SHA-256 of the handle. **`{ secret }`** — `wfk1_` + HMAC-SHA-256; use it when a custom `generateHandle` produces guessable handles. Changing or removing the secret invalidates every open handle.
- **Handle shape.** With hashing on, the default generator issues handles of 22 URL-safe characters instead of a UUID; don't parse their shape.
- **Turning hashing on for an existing store.** Entries stored before hashing was on keep their raw key. With the default generator they still resume: the first resume reads the raw key once and moves the entry to the hashed key (or consumes it if the flow finishes); the handle doesn't change. With a custom `generateHandle` the fallback is off unless you pass `legacyHandle: (token) => boolean` matching exactly the handles you issued (`rawFallback: true` without it throws). `rawFallback: false` turns the fallback off. Give flows a TTL so those raw-key entries expire.
- **Revoking a link.** Call `consume(handle)` on the strategy that issued it: it deletes the entry under its hashed key, and under the raw key while the raw-key fallback is on. The handle is the part of the `wfs` after the first `.` (the strategy name, see [Named Strategy Registry](#named-strategy-registry)).

```ts
const handle = wfs.slice(wfs.indexOf('.') + 1)
await state.consume(handle)
```

Without the strategy instance (a separate process, a database job), compute the key with `hashWfHandle(handle, secret?)`, using the same `secret` as `hashHandles`. While the raw-key fallback is on, delete the raw handle too — an entry not resumed since hashing was turned on still sits there, and the "revoked" link would still resume:

```ts
import { hashWfHandle } from '@moostjs/event-wf'

await store.delete(hashWfHandle(handle, process.env.WF_HANDLE_SECRET!))
await store.delete(handle) // pre-hashing entry
```

### When a paused state expires

To show when a link stops working (an invite's "valid until"), ask the strategy rather than recomputing it. `strategy.expiresAtFor({ ttl, expiresAt }, now?)` returns the expiry (epoch milliseconds) a `persist()` with the same options would record, without persisting anything:

```ts
const state = new HandleStateStrategy({ store, defaultTtl: 3_600_000 })

state.expiresAtFor({}) // Date.now() + 3_600_000 (the strategy's defaultTtl)
state.expiresAtFor({ ttl: 7 * 86_400_000 }) // Date.now() + 7 days
state.expiresAtFor({ ttl: 0 }) // 0: never expires
```

- `0` means nothing bounds the state: it never expires.
- `undefined` means the strategy can't tell: a subclass of a built-in strategy that overrides `persist()` returns it. The method is optional on `WfStateStrategy`, so a custom strategy may not have it at all — call it as `strategy.expiresAtFor?.(…)`. Treat `undefined` as unknown: don't show an expiry, and never read it as "never expires".
- An invalid `expiresAt` (negative, `NaN`, infinite) throws a `TypeError`.

The built-in strategies also expose their `defaultTtl`. [`wf.mint()`](/wf/api#mint-options) already returns the `expiresAt` of the token it mints, and later pauses under that token keep it.

A custom strategy can apply the same rules with [`resolveExpiresAt(options, defaultTtl, now?)`](/wf/api#resolveexpiresat-options-defaultttl-now) — note it returns `undefined`, not `0`, for a state that never expires. `resolveExpiresAt` and the [`WfPersistOptions`](/wf/api#wfpersistoptions) type are exported from `@moostjs/event-wf`.

### Named Strategy Registry

Register strategies under names and pick one per workflow (or per workflow run). The active strategy name is embedded in the issued token as `<name>.<raw>`, so resume always picks the strategy that persisted the state — each strategy can have its own independent storage.

```ts
const encapsulated = new EncapsulatedStateStrategy({ secret: process.env.WF_SECRET! })
const durable = new HandleStateStrategy({ store: new RedisStore() })

this.wf.handleOutlet({
  state: {
    strategies: { mem: encapsulated, kv: durable },
    default: (wfid) => (wfid.startsWith('auth/') ? 'kv' : 'mem'),
  },
  // ...
})
```

- `strategies` — record of named `WfStateStrategy` instances. Names must match `/^[A-Za-z0-9_-]+$/`.
- `default` — either a name string or `(wfid) => name` invoked on workflow start.

Passing a bare `WfStateStrategy` (the shortcut form) is auto-promoted to `{ strategies: { default: <strategy> }, default: 'default' }`.

### Swapping the Strategy at Runtime

A step can escalate from cheap encapsulated state to durable storage right before a long-running pause:

```ts
import { swapStrategy } from '@moostjs/event-wf'

@Step('await-approval')
async awaitApproval() {
  swapStrategy('kv') // next pause persists via the 'kv' strategy
  return outletHttp({ fields: ['decision'] })
}
```

`swapStrategy(name)` validates only the name format. Unknown names surface as a loud error from the trigger at pause time, when it cannot find the name in its registry.

To inspect the active name from within a step, use `useWfStrategy().current()`.

### Renewing the Token

One `wfs` stays valid for the whole run, which is wrong for a step that raises the privilege of whoever holds the token. For example, once an invitee has set a password, the emailed invitation link must no longer continue the flow; only the client that got this response should. Call `renewStateToken()` in that step, the way you would rotate a session id after login.

```ts
import { outletHttp, renewStateToken, Step, WorkflowParam } from '@moostjs/event-wf'

@Step('set-password')
async setPassword(@WorkflowParam('input') input?: { password: string }) {
  if (!input) return outletHttp({ fields: ['password'] })
  await this.users.setPassword(input.password)
  renewStateToken() // the emailed link stops working from the next pause on
}
```

The renewal applies to the pause that ends the current request, wherever it happens in the run. With `HandleStateStrategy` that pause is persisted under a new handle, so the old token answers 410 `WF_EXPIRED`. The new token goes out like any other, in the body `wfs` or as the cookie. Later requests re-use it as usual, until another renewal, a strategy swap or an out-of-band pause mints a new one.

It has no effect on `EncapsulatedStateStrategy`: every pause already gets a new token there, but an old token stays valid until it expires, so refuse replays in the step itself. It has no effect either when the run finishes in the same request. A failed request discards the state persisted under the new handle; under `restoreOnError` the old state is restored under the old token. `renewStateToken()` is sugar for `useWfStrategy().renewToken()`, and both throw outside a workflow run. A run started inside the step (`wf.start(…, { eventContext: current() })`, `wf.mint()`) has its own renewal and strategy name. The full rules are in the wooks guide: [Renewing the token](https://wooks.moost.org/wf/outlets.html#renewing-the-token).

## Outlets

An outlet is a delivery channel that sends the state token to the user. Two outlets are provided.

### HTTP Outlet

Returns the outlet payload as the HTTP response body. The client receives the form definition and the state token, renders the form, and submits back to the same endpoint.

```ts
import { createHttpOutlet } from '@moostjs/event-wf'

const httpOutlet = createHttpOutlet()

// With a transform function to reshape the payload:
const httpOutlet = createHttpOutlet({
  transform: (payload, context) => ({
    ...payload,
    csrfToken: generateCsrf(),
  }),
})
```

In your step, return `outletHttp(payload)` to trigger the HTTP outlet:

```ts
@Step('collect-address')
async collectAddress(
  @WorkflowParam('context') ctx: TCheckoutContext,
  @WorkflowParam('input') input?: TAddress,
) {
  if (input) {
    ctx.address = input
    return
  }
  return outletHttp({
    type: 'address-form',
    fields: ['street', 'city', 'zip', 'country'],
    defaults: ctx.address,
  })
}
```

The response the client receives is the outlet payload itself (merged with the outlet context, if any) plus the `wfs` token at the top level:

```json
{
  "type": "address-form",
  "fields": ["street", "city", "zip", "country"],
  "defaults": null,
  "wfs": "<encrypted-or-handle-token>"
}
```

To resume, the client posts the token back with the step input nested under `input`:

```json
{ "wfs": "<token>", "input": { "street": "123 Main St", "city": "Springfield", "zip": "62701", "country": "US" } }
```

### Email Outlet

Sends a token via email. You provide the send function — the outlet handles token generation and delivery orchestration.

```ts
import { createEmailOutlet } from '@moostjs/event-wf'

const emailOutlet = createEmailOutlet(async ({ target, template, context, token }) => {
  await mailer.send({
    to: target,
    subject: getSubject(template),
    html: renderTemplate(template, {
      ...context,
      actionUrl: `https://app.example.com/auth/flow?wfs=${token}`,
    }),
  })
})
```

In your step, return `outletEmail(target, template, context?)` to send an email:

```ts
@Step('send-verification')
@StepTTL(30 * 60 * 1000) // link valid for 30 minutes
async sendVerification(@WorkflowParam('context') ctx: TRegistrationContext) {
  return outletEmail(ctx.email, 'verify-email', { name: ctx.name })
}
```

When the user clicks the link, the `wfs` token in the query string resumes the workflow — `token.read` includes `'query'` by default for exactly this case. Make sure the trigger endpoint also accepts GET requests (see the [complete example](#complete-example-auth-workflows)).

The emailed token is always a new one, and the page whose request sent the email cannot continue the run (410). So a "Resend" button on the waiting page, polling the run from it, or typing an emailed code into it does not work. See [What the waiting page cannot do](#what-the-waiting-page-cannot-do).

### Custom Outlets

Implement the `WfOutlet` interface for other delivery channels (SMS, push notifications, webhooks):

```ts
import type { WfOutlet, WfOutletRequest, WfOutletResult } from '@moostjs/event-wf'

const smsOutlet: WfOutlet = {
  name: 'sms',
  tokenDelivery: 'out-of-band', // SMS recipient ≠ HTTP caller — do not leak token to the caller
  async deliver(request: WfOutletRequest, token: string): Promise<WfOutletResult | void> {
    await smsService.send({
      to: request.target!,
      body: `Your code: ${token.slice(0, 6)}`, // short code from token
    })
    // Return void — no HTTP response needed for SMS
  },
}
```

Use the generic `outlet()` helper in your step:

```ts
import { outlet } from '@moostjs/event-wf'

@Step('send-sms-code')
async sendSmsCode(@WorkflowParam('context') ctx: any) {
  return outlet('sms', { target: ctx.phone })
}
```

## Step TTL

The `@StepTTL(ms)` decorator sets an expiration time on the paused state token. The state strategy uses this to auto-expire persisted state.

```ts
import { StepTTL } from '@moostjs/event-wf'

@Step('send-recovery-email')
@StepTTL(30 * 60 * 1000) // 30 minutes // [!code focus]
async sendRecoveryEmail(@WorkflowParam('context') ctx: any) {
  return outletEmail(ctx.email, 'recovery', { name: ctx.name })
}
```

Without `@StepTTL`, the strategy's `defaultTtl` is used (or no expiration if that is also unset).

You can also set expiration inline without the decorator:

```ts
return { ...outletEmail(ctx.email, 'recovery'), expires: Date.now() + 30 * 60 * 1000 }
```

## Workflow Completion

Use the `useWfFinished()` composable in the final step to control what the HTTP trigger returns when the workflow completes:

```ts
import { useWfFinished } from '@moostjs/event-wf'

@Step('complete')
async complete(@WorkflowParam('context') ctx: any) {
  useWfFinished().set({
    type: 'redirect',             // 'redirect' or 'data'
    value: '/dashboard',          // URL for redirect, or response body for data
    status: 302,                  // optional HTTP status
    cookies: {                    // optional cookies to set
      'session-id': {
        value: ctx.sessionId,
        options: { httpOnly: true, secure: true },
      },
    },
  })
}
```

If neither `useWfFinished()` nor the trigger's `onFinished` callback is used, the outlet handler responds with the literal `{ finished: true }` — it does not expose the workflow context or state. Use `onFinished` (on the trigger config) or `useWfFinished()` (in a step) to return data from the workflow.

## Complete Example: Auth Workflows

A real-world controller with login and password recovery flows sharing a single HTTP endpoint:

```ts
import { Controller, Injectable } from 'moost'
import { Get, Post } from '@moostjs/event-http'
import {
  MoostWf,
  Workflow, WorkflowSchema, Step, WorkflowParam, StepTTL,
  outletHttp, outletEmail, useWfFinished,
  createHttpOutlet, createEmailOutlet,
  HandleStateStrategy, WfStateStoreMemory,
} from '@moostjs/event-wf'

// Auth flows are security-sensitive — HandleStateStrategy gives server-side state, revocation, and fail-closed semantics.
// Use a Redis/database-backed WfStateStore in production (WfStateStoreMemory is dev-only).
const stateStrategy = new HandleStateStrategy({ store: new WfStateStoreMemory() })

const httpOutlet = createHttpOutlet()

const emailOutlet = createEmailOutlet(async ({ target, template, context, token }) => {
  await mailer.send({
    to: target,
    template,
    data: { ...context, verifyUrl: `/auth/flow?wfs=${token}` },
  })
})

@Injectable()
@Controller('auth')
class AuthController {
  constructor(
    private wf: MoostWf,
    private users: UserService,
    private sessions: SessionService,
  ) {}

  // --- Single HTTP endpoint for all auth workflows ---
  // POST for form submissions, GET for magic links (token.read includes 'query' by default)

  @Get('flow')
  @Post('flow')
  async flow() {
    return this.wf.handleOutlet({
      allow: ['auth/login', 'auth/recovery'],
      state: stateStrategy,
      outlets: [httpOutlet, emailOutlet],
    })
  }

  // --- Login workflow ---
  // controller prefix 'auth' + workflow path 'login' = schema ID 'auth/login'

  @Workflow('login')
  @WorkflowSchema([
    'login-form',
    { condition: (ctx) => ctx.mfaRequired, steps: ['mfa-verify'] },
    'create-session',
  ])
  loginFlow() {}

  @Step('login-form')
  async loginForm(
    @WorkflowParam('context') ctx: any,
    @WorkflowParam('input') input?: { username: string; password: string },
  ) {
    if (input) {
      const user = await this.users.authenticate(input.username, input.password)
      ctx.userId = user.id
      ctx.mfaRequired = user.mfaEnabled
      return
    }
    return outletHttp({ type: 'login', fields: ['username', 'password'] })
  }

  @Step('mfa-verify')
  async mfaVerify(
    @WorkflowParam('context') ctx: any,
    @WorkflowParam('input') input?: { code: string },
  ) {
    if (input) {
      await this.users.verifyMfa(ctx.userId, input.code)
      return
    }
    return outletHttp({ type: 'mfa', fields: ['code'] })
  }

  // --- Recovery workflow --- (effective schema ID: 'auth/recovery')

  @Workflow('recovery')
  @WorkflowSchema(['recovery-email', 'send-link', 'reset-password', 'create-session'])
  recoveryFlow() {}

  @Step('recovery-email')
  async recoveryEmail(
    @WorkflowParam('context') ctx: any,
    @WorkflowParam('input') input?: { email: string },
  ) {
    if (input) {
      const user = await this.users.findByEmail(input.email)
      ctx.userId = user.id
      ctx.email = user.email
      ctx.name = user.name
      return
    }
    return outletHttp({ type: 'email-form', fields: ['email'] })
  }

  @Step('send-link')
  @StepTTL(30 * 60 * 1000) // 30-minute magic link
  async sendLink(@WorkflowParam('context') ctx: any) {
    return outletEmail(ctx.email, 'recovery', { name: ctx.name })
  }

  @Step('reset-password')
  async resetPassword(
    @WorkflowParam('context') ctx: any,
    @WorkflowParam('input') input?: { password: string },
  ) {
    if (input) {
      await this.users.resetPassword(ctx.userId, input.password)
      return
    }
    return outletHttp({ type: 'password-form', fields: ['password'] })
  }

  // --- Shared completion step ---

  @Step('create-session')
  async createSession(@WorkflowParam('context') ctx: any) {
    const session = await this.sessions.create(ctx.userId)
    useWfFinished().set({
      type: 'redirect',
      value: '/dashboard',
      cookies: { sid: { value: session.id, options: { httpOnly: true } } },
    })
  }
}
```

**Client-side flow for login** (the `wfs` minted at start is reused across every resume — with `HandleStateStrategy` the engine re-persists under the same handle):

```
POST /auth/flow  { "wfid": "auth/login" }
  ← 200  { "type": "login", "fields": ["username", "password"], "wfs": "T1" }

POST /auth/flow  { "wfs": "T1", "input": { "username": "alice", "password": "s3cret" } }
  ← 200  { "type": "mfa", "fields": ["code"], "wfs": "T1" }
  (or skip MFA if not required → redirect directly)

POST /auth/flow  { "wfs": "T1", "input": { "code": "123456" } }
  ← 302  Location: /dashboard   Set-Cookie: sid=...
```

**Client-side flow for recovery** (the email link carries a **new** token `T2`, because an [out-of-band](#out-of-band-outlets) pause always gets one. The browser's `T1` stops working, so only the mailbox owner can continue. From the link on, `T2` is re-used as usual):

```
POST /auth/flow  { "wfid": "auth/recovery" }
  ← 200  { "type": "email-form", "fields": ["email"], "wfs": "T1" }

POST /auth/flow  { "wfs": "T1", "input": { "email": "alice@example.com" } }
  ← 200  (email with T2 sent, workflow paused at email outlet — no wfs in response; tokenDelivery: 'out-of-band')

POST /auth/flow  { "wfs": "T1" }
  ← 410  { "code": "WF_EXPIRED", ... }   (the browser's token cannot continue the run)

GET /auth/flow?wfs=T2            (magic link — handled by the @Get('flow') route)
  ← 200  { "type": "password-form", "fields": ["password"], "wfs": "T2" }

POST /auth/flow  { "wfs": "T2", "input": { "password": "n3wP@ss" } }
  ← 302  Location: /dashboard   Set-Cookie: sid=...
```

## Initial Context

Use `initialContext` to seed the workflow context from the request body when starting:

```ts
this.wf.handleOutlet({
  // ...
  initialContext: (body, wfid) => ({
    startedAt: Date.now(),
    source: body?.referrer ?? 'direct',
  }),
})
```

The function receives the parsed request body and the workflow ID.

## Composables

### `useWfOutlet()`

Advanced composable for accessing outlet infrastructure from within a workflow step:

```ts
import { useWfOutlet } from '@moostjs/event-wf'

const { getOutlets, getOutlet } = useWfOutlet()
```

Most steps do not need this — use `outletHttp()` / `outletEmail()` / `outlet()` instead.

### `useWfStrategy()`

Inspect or swap the active state strategy name from within a workflow step. The new name applies to the **next** pause — it travels back to the outlet trigger via `output.inputRequired.stateStrategy` and persists in the issued token's prefix.

```ts
import { swapStrategy, useWfStrategy } from '@moostjs/event-wf'

const { current, swap } = useWfStrategy()
current() // → 'mem'
swap('kv') // or use the sugar: swapStrategy('kv')
```

Only the name format is validated here (`/^[A-Za-z0-9_-]+$/`); existence in the trigger's registry is validated at pause time. `current()` and `swap()` throw outside a workflow run, and `current()` also throws in a run started without a strategy name (a `wf.start()` without `strategy`). The name travels in a copy of `inputRequired`, so the outlet object a step returned is never modified.

`renewToken()` (sugar: `renewStateToken()`) makes the pause that ends the current request persist under a new state token. See [Renewing the Token](#renewing-the-token).

### `useWfFinished()`

Sets the completion response when the workflow finishes. See [Workflow Completion](#workflow-completion) above.

```ts
import { useWfFinished } from '@moostjs/event-wf'

useWfFinished().set({ type: 'data', value: { success: true } })
```
