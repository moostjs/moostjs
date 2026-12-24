# Testing

A workflow runs without a server: create an app with `MoostWf`, start the run, and look at the result. The examples use Vitest. How to set it up for a Moost project, and how to replace a service, is in [Testing](/moost/testing).

## Test a workflow

This tests the checkout of the [Quick Start](./quick-start):

```ts
// src/orders/order.flow.spec.ts
import { Moost } from 'moost'
import { MoostWf } from '@moostjs/event-wf'
import { beforeAll, expect, it } from 'vitest'
import { OrderFlow, type OrderContext } from './order.flow'

const wf = new MoostWf<OrderContext>()

beforeAll(async () => {
  const app = new Moost()
  app.adapter(wf)
  app.registerControllers(OrderFlow)
  await app.init()
})

it('waits for an address, then charges', async () => {
  const paused = await wf.start('orders/checkout', { orderId: 'A-1', total: 30 })
  expect(paused.inputRequired).toEqual({ fields: ['address'] })

  const saved = JSON.parse(JSON.stringify(paused.state)) // as your store would keep it
  const done = await wf.resume(saved, { input: { address: '1 Main St' } })
  expect(done.finished).toBe(true)
  expect(done.state.context).toMatchObject({ address: '1 Main St', paid: true })
})
```

Send the state through JSON as above. Otherwise you do not notice that a `Date` or a `Map` in the context would be lost.

To test a step on its own, resume at that step: take the state of a paused run and change its context. For logic without a workflow around it, call the method or the service directly.

## Test a flow over HTTP

`http.request()` sends a request through the whole app without opening a port. This test covers the [password recovery](./email-links), with a mailer that keeps the emails:

```ts
// src/account/recovery.spec.ts
import { MoostHttp } from '@moostjs/event-http'
import { MoostWf } from '@moostjs/event-wf'
import { createReplaceRegistry, Injectable, Moost } from 'moost'
import { beforeAll, expect, it } from 'vitest'
import { Mailer } from './mailer'
import { RecoveryController } from './recovery.controller'
import { RecoveryFlow } from './recovery.flow'

const mails: string[] = []
const http = new MoostHttp()

@Injectable()
class TestMailer {
  async send(_to: string, text: string) {
    mails.push(text)
  }
}

beforeAll(async () => {
  const app = new Moost()
  app.adapter(http)
  app.adapter(new MoostWf())
  app.setReplaceRegistry(createReplaceRegistry([Mailer, TestMailer]))
  app.registerControllers(RecoveryController, RecoveryFlow)
  await app.init()
})
```

```ts
async function post(body: object) {
  const res = await http.request('/account/recovery', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: res!.status, body: await res!.json() }
}

it('lets only the mailed link go on, and only once', async () => {
  const { body } = await post({ wfid: 'account/recovery' })
  await post({ wfs: body.wfs, input: { email: 'ann@example.com' } })
  const link = mails.at(-1)!.split('wfs=')[1]

  expect((await post({ wfs: body.wfs })).status).toBe(410)
  expect((await post({ wfs: link })).body.form).toBe('new-password')
  await post({ wfs: link, input: { password: 'correct horse battery' } })
  expect((await post({ wfs: link })).body.code).toBe('WF_EXPIRED')
})
```

Worth a test in every flow with a link: the link works, it works once, and the browser that asked for it cannot go on.

## Test your state store

`checkWfStateStoreContract()` checks a store of your own against all rules. See [Write a store](./state#write-a-store).

## Next

- [Testing](/moost/testing): the setup, several apps in one process, replacing services.
- [Watch runs](./spies): check in a test which steps have run.
