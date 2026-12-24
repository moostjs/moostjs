# Outlets API

Everything that `@moostjs/event-wf` exports for [forms](./forms), [email links](./email-links) and [stored state](./state). The rest is in the [API](./api).

## The trigger

### `wf.handleOutlet(config)`

Reads the token or the workflow id from the request, resumes or starts the run, stores the state if the run waits, and returns the answer. Call it in an HTTP handler and return its result. A request with a token resumes, also if it has a workflow id too.

| Option | Default | Meaning |
|---|---|---|
| `state` | required | A strategy, or `{ strategies, default }` with several [named ones](./state#use-both). A name may have letters, digits, `_` and `-`. |
| `outlets` | required | The outlets the steps use. |
| `allow` | all | Workflows this route may start and resume. `[]`: none. See [the lists](./access#the-lists). |
| `resumeOnly` | | Workflows it may only resume. |
| `startOnly` | | Workflows it may only start. |
| `block` | | Workflows it refuses. |
| `token.read` | `['body', 'query', 'cookie']` | Where the token is looked for, in this order. |
| `token.write` | `'body'` | `'cookie'`: send it as a [cookie](./forms#the-token-in-a-cookie). |
| `token.name` | `'wfs'` | The name of the field, query parameter or cookie. |
| `wfidName` | `'wfid'` | The name of the field or query parameter with the workflow id. |
| `initialContext` | `{}` | `(body, wfid, flowId) => context`: the [first context](./forms#fill-the-context-at-the-start). Decide by `flowId`, not by `wfid`. |
| `onFinished` | | `({ context, schemaId }) => body`: the last answer. Replaces `useWfFinished()`. |
| `beforeResume` | | `(state, { strategy }) => void`: throw to [refuse a run](./access#refuse-a-single-run). |
| `beforePersist` | | `(state, pause) => void`: called before a state is stored. Throw to stop, for example if the context is too large. Change nothing in `pause`. After a `StepRetriableError`, `pause.outlet` is `'error'`. |
| `renderEnvelope` | | `(body, info) => body`: change each answer, for example to translate a form. Return a copy. Not called for redirects and errors. |
| `restoreOnError` | `false` | `true` or `(error) => boolean`: [keep the token](./state#keep-the-token-after-a-failure) if a request fails. |
| `maxRestores` | `3` | How often one token can be kept in this way. |
| `around` | | `(run) => Promise`: wrap the request, for example in a [transaction](./state#one-transaction). It may call `run()` again. |

In `renderEnvelope`, `info` is `{ phase: 'paused' | 'finished', schemaId, context, outlet? }`.

The type of the config is `WfOutletTriggerConfig`, with `WfOutletTokenConfig` for `token`.

### `wf.mint(options)`

Starts a workflow on the server and returns a token for its first pause, to [send as a link](./email-links#send-a-link-from-the-server). No outlet is called and no list is checked.

| Option | Default | Meaning |
|---|---|---|
| `wfid` | required | The workflow to start. |
| `state` | required | The same as in the trigger that takes the link. |
| `context` | `{}` | The first context. |
| `input` | | The input for the first step. |
| `ttl` | `defaultTtl` of the strategy | How long the token lives, in milliseconds. `0`: for ever. If the step sets a shorter time, that one counts. |
| `meta` | | Data of your own, kept in `state.meta`. |
| `eventContext` | | As in [`start()`](./api#start-id-context-opts). |

It resolves to:

| Field | Meaning |
|---|---|
| `token` | The token, or `undefined` if the run finished. |
| `expiresAt` | When it ends, in milliseconds. `0`: never. `undefined`: not known. |
| `inputRequired` | What the step asked for. |
| `output` | The whole [result](./api#tflowoutput-t-i-ir) of the run. |

### Error codes

`WF_TRIGGER_ERRORS` has the status and the English message of [each code](./access#the-errors-of-a-trigger). Types: `WfTriggerErrorCode`, `WfTriggerErrorBody`.

## In a step

### `outletHttp(form, context?)`

Return it to ask the client. `form` must be an object, or the answer has no token. The fields of `context` are added to the answer.

### `outletEmail(target, template, context?)`

Return it to send an email. The three values arrive in your [send function](#createemailoutlet-send).

### `outlet(name, data?)`

Return it to use an outlet of your own. `data` is `{ payload?, target?, template?, context? }`.

### `useWfFinished()`

`set({ type, value, status?, cookies? })` sets the [last answer](./forms#finish), `get()` returns it. Type: `WfFinishedResponse`.

### `renewStateToken()`

The next pause gets a [new token](./state#give-out-a-new-token), and the old one stops working. No effect with an `EncapsulatedStateStrategy`, and none if the run finishes in this request.

### `swapStrategy(name)`

The next pauses use the strategy with this name.

### `useWfStrategy()`

`current()` returns the name of the strategy, `swap(name)` and `renewToken()` do the same as the two functions above. All of them throw outside a run. `current()` also throws in a run that was started without a strategy.

### `useWfOutlet()`

`getOutlets()` and `getOutlet(name)` return the outlets of the trigger. Rarely needed.

## Outlets

### `createHttpOutlet(options?)`

Answers the request with the form. Its name is `http`.

`options.transform` is `(payload, context) => body` and changes the body. The default is `{ ...payload, ...context }`: if you replace it, keep `context`, which has the error text of a form.

```ts
createHttpOutlet({
  transform: (payload, context) => ({ ...(payload as object), ...context, version: 2 }),
})
```

### `createEmailOutlet(send)`

Calls `send({ target, template, context, token })`. Its name is `email`, and the answer to the client is `{ "sent": true, "outlet": "email" }`.

### `WfOutlet`

```ts
interface WfOutlet {
  readonly name: string
  readonly tokenDelivery?: 'caller' | 'out-of-band' // default: 'caller'
  deliver(request: WfOutletRequest, token: string): Promise<WfOutletResult | void>
}
```

- `request` is `{ outlet, payload?, target?, template?, context? }`.
- With [`'out-of-band'`](./email-links#another-channel) the client does not get the token.
- `deliver()` returns the answer to the client: `{ response?, status?, headers?, cookies? }`. Without a `response` the body is `{ "waiting": true }`, and it has no token. `cookies` is `{ name: { value, options } }`.

## State strategies

### `HandleStateStrategy`

Keeps the state [in your store](./state#store-the-state-on-the-server).

| Option | Default | Meaning |
|---|---|---|
| `store` | required | A `WfStateStore`. |
| `defaultTtl` | never expires | How long a state lives, in milliseconds. |
| `hashHandles` | `false` | `true` or an object: store a hash of the handle instead of the handle. |
| `generateHandle` | a random UUID, or 22 random characters with `hashHandles` | Makes a handle. It must be impossible to guess. |

`hashHandles` as an object (`WfHandleHashOptions`):

| Option | Default | Meaning |
|---|---|---|
| `secret` | | Use a keyed hash (HMAC). Needed if your own handles could be guessed. A new secret makes all open tokens useless. |
| `rawFallback` | `true`, with your own `generateHandle` only together with `legacyHandle` | Accept states that were stored before hashing was turned on. |
| `legacyHandle` | | `(handle) => boolean`: which handles your own generator made at that time. |

`storeKeysFor(handle)` returns the keys under which the state may be stored, to [look up the record behind a link](https://wooks.moost.org/wf/outlets.html#finding-the-record-behind-a-link).

### `EncapsulatedStateStrategy`

Keeps the state [encrypted in the token](./state#keep-the-state-in-the-token), with AES-256-GCM.

| Option | Default | Meaning |
|---|---|---|
| `secret` | required | 32 bytes, as a `Buffer` or as 64 hexadecimal characters. |
| `defaultTtl` | never expires | How long a token works, in milliseconds. |

### `WfStateStrategy`

Both classes have these methods, and a strategy of your own needs the first three.

| Method | Meaning |
|---|---|
| `persist(state, options?, { handle }?)` | Store the state, return the handle. `options` (`WfPersistOptions`): `ttl` or `expiresAt` (a time in milliseconds), the earlier one counts. `0`: never. A negative `expiresAt` is a `TypeError`. `handle`: the one to use again, if possible. |
| `retrieve(handle)` | Read the state, or `null`. It must not change anything. |
| `consume(handle)` | Read the state and make the handle useless, in one atomic operation. Also the way to [revoke](./state#revoke-a-token). |
| `expiresAtFor(options?, now?)` | When a state stored now would end. `0`: never. `undefined`: not known. |

`resolveExpiresAt(options, defaultTtl, now?)` applies the rules of the two classes in your own strategy. It returns `undefined` for never.

### `WfStateStore`

| Method | Meaning |
|---|---|
| `set(key, state, expiresAt?)` | Store or replace. |
| `get(key)` | `{ state, expiresAt? }` or `null`. |
| `getAndDelete(key)` | The same, and delete, in one atomic operation. |
| `delete(key)` | Delete. |
| `cleanup?()` | Delete what has expired, return how many. |

The [rules of a store](./state#write-a-store) matter for security. `WfStateStoreMemory` is the one for development. `WfState` is the type of a state.

### `hashWfHandle(handle, secret?)`

The key under which `hashHandles` stores a handle, for code that has the store but not the strategy: `wfh1_…`, or `wfk1_…` with a `secret`. States from before hashing was turned on are stored under the handle itself. So to revoke a token in this way, delete both keys.

## Less common

### `normalizeWfId(id)`

Removes the leading slashes of a workflow id, to compare two of them.

### `createOutletHandler(app)`, `handleWfOutletRequest(config, deps)`, `mintWfToken(app, options)`

The functions behind `handleOutlet()` and `mint()`, for an app on plain Wooks. `createOutletHandler()` returns a function that takes the config. See the [Wooks site](https://wooks.moost.org/wf/outlets.html). Types: `WfOutletTriggerDeps`, `WfStartRunner`, `WfPauseRequest`, `WfMintTokenOptions`, `WfMintTokenResult`.
