# Store Paused State

While a run waits, its state must be kept somewhere, and the client gets a token for it. In a [trigger](./forms) the option `state` decides how. There are two ways:

| | `HandleStateStrategy` | `EncapsulatedStateStrategy` |
|---|---|---|
| The state is | in your store | encrypted inside the token |
| The token is | a random id | the state itself, a long text |
| A used token | is dead, or stands at the next step | works again until it expires |
| You can revoke it | yes | no |
| You need | Redis or a database | nothing |

::: danger When in doubt, store the state
Use `HandleStateStrategy` for everything that has an effect: a login, a password, a payment, a permission, an invitation. The encrypted token can be used again and again, and each time the steps after it run again.
:::

## Store the state on the server

```ts
// src/workflow/state.ts
import { HandleStateStrategy } from '@moostjs/event-wf'
import { redis } from '../redis'
import { RedisStateStore } from './redis-store'

export const wfState = new HandleStateStrategy({
  store: new RedisStateStore(redis),
  defaultTtl: 30 * 60_000, // 30 minutes; without it a state never expires
  hashHandles: true, // see below
})
```

`WfStateStoreMemory` is the store for development. It is lost on a restart, and a second process does not see it. It also keeps the objects themselves, so it does not show you that a `Date` in the context [would not survive](./steps#read-the-context-and-the-input).

### Write a store

If your data is in Atscript DB, take the [ready store](https://ui.atscript.dev/workflows/store) that keeps the runs in a table. Otherwise a store is a class with four methods. This one uses the `redis` package:

```ts
// src/workflow/redis-store.ts
import type { WfState, WfStateStore } from '@moostjs/event-wf'
import type { RedisClientType } from 'redis'

export class RedisStateStore implements WfStateStore {
  constructor(private redis: RedisClientType) {}

  async set(key: string, state: WfState, expiresAt?: number) {
    const expiry = expiresAt ? { expiration: { type: 'PXAT', value: expiresAt } as const } : {}
    await this.redis.set(`wf:${key}`, JSON.stringify(state), expiry)
  }

  async get(key: string) {
    return this.entry(await this.redis.get(`wf:${key}`))
  }

  async getAndDelete(key: string) {
    return this.entry(await this.redis.getDel(`wf:${key}`)) // one atomic command
  }

  async delete(key: string) {
    await this.redis.del(`wf:${key}`)
  }

  private entry(json: string | null) {
    return json ? { state: JSON.parse(json) as WfState } : null
  }
}
```

The security of the tokens depends on these rules:

- **`getAndDelete()` is one atomic operation**: `GETDEL` in Redis, `DELETE … RETURNING` in SQL, `findOneAndDelete` in MongoDB. With a read and a separate delete, two requests can use the same token.
- **Keys are compared exactly**, with upper and lower case. The default text comparison of MySQL and SQL Server is not exact: use a binary column there.
- **An expired state is never returned**, by `get()` or by `getAndDelete()`.
- **`get()` changes nothing**, and `set()` replaces what was there.
- **The whole state is kept**, with its field `meta`.

Check your store in a test. The function returns what is wrong with it, so you expect an empty list:

```ts
import { checkWfStateStoreContract } from '@prostojs/wf/testing'

expect(await checkWfStateStoreContract(() => new RedisStateStore(redis))).toEqual([])
```

It needs `npm install -D @prostojs/wf`.

### Hash the tokens in the store

By default the key in the store is what the client holds. Whoever reads the store, or a backup of it, can go on with every waiting run. With `hashHandles: true` the store has only a hash of it. You can turn this on later: runs that are already waiting go on as before. If you use your own `generateHandle`, read about [`hashHandles`](./outlets-api#handlestatestrategy) first.

### Revoke a token

A token is `<strategy>.<handle>`. Give the part after the first dot to `consume()`:

```ts
const handle = token.slice(token.indexOf('.') + 1)
await wfState.consume(handle)
```

The next request with this token answers 410.

## Keep the state in the token

```ts
import { EncapsulatedStateStrategy } from '@moostjs/event-wf'

const state = new EncapsulatedStateStrategy({
  secret: process.env.WF_SECRET!, // 32 bytes: 64 hexadecimal characters
  defaultTtl: 30 * 60_000,
})
```

The client cannot read or change the state. Good for a form of several pages that only collects data. Know the limits:

- A copy of the token works until it expires, also after the run has finished.
- The token changes with every answer, and it grows with the context. In a cookie it can reach the limit of the browser, 4096 bytes.
- Its length still tells something about the size of the state.
- A counter in the context, such as failed tries, does not protect anything: the client can send the older token again.

## Use both

Give each strategy a name, and choose one for each workflow:

```ts
import { normalizeWfId } from '@moostjs/event-wf'

this.wf.handleOutlet({
  allow: ['account/login', 'orders/survey'],
  state: {
    strategies: { stored: wfState, sealed },
    default: (_wfid, flowId) =>
      normalizeWfId(flowId) === 'orders/survey' ? 'sealed' : 'stored',
  },
  outlets: [createHttpOutlet()],
})
```

::: warning Decide by `flowId`
The first argument is the id as the client has written it. `account/login` and `/account/login` start the same workflow, so a check of that text can be tricked into the weaker strategy. The second argument is the id of the workflow that really runs. `normalizeWfId()` removes its leading `/`.
:::

A step can change the strategy for the next pause, for example before a long wait: `swapStrategy('stored')`. A name that the trigger does not know fails at that pause.

## How long a run can wait

Each pause has its own lifetime, counted from that pause: the `@StepTTL(ms)` or `expires` of the step, otherwise `defaultTtl`. A run with many forms does not expire in the middle. A [link](./email-links#how-long-a-link-works) is different: it keeps the end it was sent with.

To show the end to a person, ask the strategy: `wfState.expiresAtFor({ ttl })` returns the time in milliseconds, `0` for never, and `undefined` if it does not know. In that last case, show nothing.

## When the token changes

With a stored state the token stays the same for the whole run, so the customer can reload the page. It changes in three cases:

- the next step goes out [by email](./email-links) or another channel;
- a step has called `swapStrategy()` with another name;
- a step has called `renewStateToken()`.

If two requests use one token at the same moment, one wins and the other gets 410. If the run then waits again, the next request with this token works.

### Give out a new token

Call `renewStateToken()` in a step that gives the holder more rights. After an invited person has set a password, for example, the link in the mailbox should no longer open the run:

```ts
@Step('set-password')
async setPassword(@WorkflowParam('input') input?: { password: string }) {
  if (!input?.password) return outletHttp({ form: 'password', fields: ['password'] })
  await this.users.setPassword(input.password)
  renewStateToken() // [!code focus]
}
```

The next form comes with a new token, and the old one answers 410. It has no effect with an `EncapsulatedStateStrategy`.

## Keep the token after a failure

If a step throws an ordinary error, the token is dead. To let the client try again after a technical failure, tell the trigger which errors are harmless:

```ts
restoreOnError: (error) => error instanceof DatabaseUnavailable,
maxRestores: 3, // the default
```

The state from before the request comes back, and with it everything in the context, also a counter of wrong passwords. All steps of that request run again. So never use `restoreOnError: true` where somebody could guess, and [read the details](https://wooks.moost.org/wf/failures#keep-the-token) first.

## One transaction

If the state store and your data are in the same database, `around` puts a whole request into one transaction:

```ts
around: (run) => db.transaction(() => run()),
```

If anything fails, the data and the token are as before. A wrong try that must be counted therefore has to show the form again, not throw. See [Transactions](https://wooks.moost.org/wf/failures#one-transaction).

## Next

- [Restrict a trigger](./access): who may start and resume what.
- [Outlets API](./outlets-api): options of the strategies.
- [Outlets on the Wooks site](https://wooks.moost.org/wf/tokens): every rule about tokens and expiry in detail.
