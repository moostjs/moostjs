# Forms over HTTP

For a process with several forms, such as a checkout or a sign-up, you need only one route. It starts the workflow, sends each form to the client, and resumes the run with the answer. Moost stores the state and gives the client a token for it.

## The route

```ts
// src/workflow/state.ts
import { HandleStateStrategy, WfStateStoreMemory } from '@moostjs/event-wf'

export const wfState = new HandleStateStrategy({
  store: new WfStateStoreMemory(), // development only: lost on a restart
  defaultTtl: 30 * 60_000, // a waiting run can go on for 30 minutes
})
```

```ts
// src/orders/checkout.controller.ts
import { Controller } from 'moost'
import { Post } from '@moostjs/event-http'
import { createHttpOutlet, MoostWf } from '@moostjs/event-wf'
import { wfState } from '../workflow/state'

@Controller('orders')
export class CheckoutController {
  constructor(private wf: MoostWf) {}

  @Post('checkout')
  trigger() {
    return this.wf.handleOutlet({
      allow: ['orders/checkout'], // the only workflow this route runs
      state: wfState, // where waiting runs are kept
      outlets: [createHttpOutlet()], // how questions reach the client
    })
  }
}
```

A route like this is called a **trigger**. An **outlet** is a way to deliver a question: as the answer to the request, or by email.

::: danger Always set `allow`
Without it, a client can start and resume every workflow of the app through this route. More in [Restrict a trigger](./access).
:::

## The steps

A step asks with `outletHttp(form)`. The form is your own description of what the client should show. It must be an object.

```ts
// src/orders/checkout.flow.ts
import { randomUUID } from 'node:crypto'
import { Controller } from 'moost'
import { outletHttp, Step, useWfFinished, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'

interface CheckoutContext {
  address?: string
}

@Controller('orders')
export class CheckoutFlow {
  @Workflow('checkout')
  @WorkflowSchema<CheckoutContext>(['address', 'confirm', 'place'])
  checkout() {}

  @Step('address')
  address(
    @WorkflowParam('context') order: CheckoutContext,
    @WorkflowParam('input') input?: { address?: string },
  ) {
    const form = { form: 'address', fields: ['address'] }
    if (!input) return outletHttp(form) // first visit
    if (!input.address) return outletHttp(form, { error: 'Enter an address' }) // ask again
    order.address = input.address
  }

  @Step('confirm')
  confirm(
    @WorkflowParam('context') order: CheckoutContext,
    @WorkflowParam('input') input?: { confirmed?: boolean },
  ) {
    if (!input?.confirmed) return outletHttp({ form: 'confirm', address: order.address })
  }

  @Step('place')
  place() {
    useWfFinished().set({ type: 'data', value: { orderId: randomUUID() } })
  }
}
```

## What the client does

It sends one of two things to the route:

- `{ "wfid": "orders/checkout" }` to start, with the id of the workflow;
- `{ "wfs": "<token>", "input": { … } }` to go on, with the token of the last answer.

```
POST /orders/checkout   {"wfid":"orders/checkout"}
201  {"form":"address","fields":["address"],"wfs":"default.840d9400-…"}

POST /orders/checkout   {"wfs":"default.840d9400-…","input":{"address":""}}
201  {"form":"address","fields":["address"],"error":"Enter an address","wfs":"default.840d9400-…"}

POST /orders/checkout   {"wfs":"default.840d9400-…","input":{"address":"1 Main St"}}
201  {"form":"confirm","address":"1 Main St","wfs":"default.840d9400-…"}

POST /orders/checkout   {"wfs":"default.840d9400-…","input":{"confirmed":true}}
201  {"orderId":"914d4b5a-d2d0-46a9-b1e3-87d89e28e8ff"}
```

Always use the token of the latest answer. Here it stays the same for the whole run, but it changes in [some cases](./state#when-the-token-changes).

An answer without `wfs` means that the run is finished, or that it goes on [by email](./email-links). After the end, the token is worth nothing: the same request again answers 410. A client that gets a 410 has to start again.

Whoever has the token can go on with the run. Treat it like a session id: keep it out of logs, and send it over HTTPS only.

You can also have the page ready-made: with Atscript UI, a step asks for a form that is described in an `.as` file, and one component for Vue or React shows every form of the workflow. See [Workflows](https://ui.atscript.dev/workflows/) in its docs.

## Ask again when the input is wrong

Return the form once more, with a second argument. Its fields are added to the answer:

```ts
return outletHttp(form, { error: 'Enter an address' })
```

The run waits at the same step, and the token stays valid.

::: warning Do not throw for a wrong input
An error that a step throws ends the run. The client gets the error, and every later request with its token answers 410. One typing mistake would send the customer back to the start.
:::

`input` is whatever the client has sent. Check it by hand, as above, or with a [validation pipe](/validation/). A failed validation is an error too, so catch it in the step if the customer should be able to try again. With Atscript UI, [`@WfInput()`](https://ui.atscript.dev/workflows/form-input) does this for you: it checks the answer and sends the form back with the errors at their fields.

If a **service** fails, not the input, throw a [`StepRetriableError`](./errors#in-a-run-started-by-a-form): the client can then send the same request again.

## Finish

Without anything else, the last answer is `{ "finished": true }`. The context is never sent. To answer with something else, call `useWfFinished().set(…)` in a step:

```ts
useWfFinished().set({
  type: 'redirect',
  value: '/orders',
  cookies: {
    sid: {
      value: sessionId,
      options: { path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
    },
  },
})
```

| Field | Meaning |
|---|---|
| `type` | `'data'`: `value` is the body. `'redirect'`: `value` is the address. |
| `value` | The body or the address. |
| `status` | The HTTP status. Default: `302` for a redirect, otherwise the usual one of the request. |
| `cookies` | Cookies to set: `{ name: { value, options } }`. `maxAge` is in seconds. |

Give a cookie the `path`. Without it, the browser sends the cookie only to addresses next to this route.

A page that calls the route with `fetch()` follows a redirect by itself and does not change the address of the page. Send such a client the address as data.

You can also decide it in the trigger, for all its workflows, with `onFinished: ({ context, schemaId }) => …`. It returns the body, and `useWfFinished()` is then ignored.

## Fill the context at the start

The context starts empty. `initialContext` in the trigger returns the first one:

```ts
initialContext: (body) => ({
  userId: currentUserId(), // from the session, not from the body
  coupon: typeof body?.coupon === 'string' ? body.coupon : undefined,
}),
```

`body` comes from the client. Take single fields out of it and check them.

## The token in a cookie

With `token: { write: 'cookie' }` the token goes into a cookie (`HttpOnly`, `SameSite=Strict`, and `Secure` when the request came over HTTPS) and not into the body. A browser has only one such cookie, so two tabs with the same trigger disturb each other: the form of one tab may continue the run of the other. Use the body, which is the default, unless you know that only one page is open. The [rules for cookies](https://wooks.moost.org/wf/tokens#the-token-in-a-cookie) are on the Wooks site.

## Next

- [Email links](./email-links): send the next step to a mailbox.
- [Store paused state](./state): a real store, before you go live.
- [Restrict a trigger](./access): `allow` and its relatives, and all error codes.
- [Outlets API](./outlets-api): all options of `handleOutlet()`.
