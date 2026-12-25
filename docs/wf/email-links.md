# Email Links

A step can send an email with a link and wait until the link is opened. Use it to recover a password, confirm an address, invite somebody or ask for an approval.

It builds on [Forms over HTTP](./forms): the same trigger, with one more outlet.

## Password recovery, from start to end

The customer types an email address, opens the link in the mailbox, and chooses a new password.

First the trigger. `createEmailOutlet()` gets your function that sends the email. The `token` in it belongs into the link:

```ts
// src/account/recovery.controller.ts
import { Controller } from 'moost'
import { Post } from '@moostjs/event-http'
import { createEmailOutlet, createHttpOutlet, MoostWf } from '@moostjs/event-wf'
import { wfState } from '../workflow/state'
import { Mailer } from './mailer'

@Controller('account')
export class RecoveryController {
  constructor(private wf: MoostWf, private mailer: Mailer) {}

  private emailOutlet = createEmailOutlet(async ({ target, template, token }) => {
    await this.mailer.send(
      target,
      template === 'recovery'
        ? `Choose a new password: https://shop.example/recover?wfs=${token}`
        : 'Somebody asked for a new password. There is no account for this address.',
    )
  })

  @Post('recovery')
  trigger() {
    return this.wf.handleOutlet({
      allow: ['account/recovery'],
      state: wfState,
      outlets: [createHttpOutlet(), this.emailOutlet],
    })
  }
}
```

Then the steps:

```ts
// src/account/recovery.flow.ts
import { Controller } from 'moost'
import { outletEmail, outletHttp, Step, StepTTL, useWfFinished, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'
import { Users } from './users'

interface RecoveryContext {
  email: string
  userId?: string
  linkSent?: boolean
}

@Controller('account')
export class RecoveryFlow {
  constructor(private users: Users) {}

  @Workflow('recovery')
  @WorkflowSchema<RecoveryContext>(['ask-email', 'send-link', 'new-password'])
  recovery() {}

  @Step('ask-email')
  async askEmail(
    @WorkflowParam('context') run: RecoveryContext,
    @WorkflowParam('input') input?: { email?: string },
  ) {
    if (!input?.email) return outletHttp({ form: 'email', fields: ['email'] })
    run.email = input.email
    run.userId = (await this.users.findByEmail(input.email))?.id
  }

  // …the two steps below
}
```

```ts
@Step('send-link')
@StepTTL(30 * 60_000) // the link works for 30 minutes
sendLink(@WorkflowParam('context') run: RecoveryContext) {
  if (run.linkSent) return // the link was opened: go on // [!code focus]
  run.linkSent = true // [!code focus]
  return outletEmail(run.email, run.userId ? 'recovery' : 'no-account')
}

@Step('new-password')
async newPassword(
  @WorkflowParam('context') run: RecoveryContext,
  @WorkflowParam('input') input?: { password?: string },
) {
  const form = { form: 'new-password', fields: ['password'] }
  if (!input) return outletHttp(form)
  if (!input.password || input.password.length < 12) {
    return outletHttp(form, { error: 'Use at least 12 characters' })
  }
  await this.users.setPassword(run.userId!, input.password) // and end the user's sessions
  useWfFinished().set({ type: 'data', value: { done: true } })
}
```

`Mailer` and `Users` are your own services. If you do not want to write a flow like this yourself, Aooth has it ready: [password recovery](https://aooth.moost.org/moost/recovery), sign-up and [invites](https://aooth.moost.org/moost/invites).

::: warning A step that sends needs a flag
Opening the link resumes the run, and a resume runs the waiting step **again**. Without `linkSent`, each click would send another email and the customer would never see the password form.
:::

### What happens

```
POST /account/recovery   {"wfid":"account/recovery"}
201  {"form":"email","fields":["email"],"wfs":"default.da4e67a9-…"}

POST /account/recovery   {"wfs":"default.da4e67a9-…","input":{"email":"ann@example.com"}}
201  {"sent":true,"outlet":"email"}

     email to ann@example.com:
     Choose a new password: https://shop.example/recover?wfs=default.644a09aa-…
```

The link opens a page of your front end. This page sends the token to the trigger and shows the form that comes back:

```
POST /account/recovery   {"wfs":"default.644a09aa-…"}
201  {"form":"new-password","fields":["password"],"wfs":"default.644a09aa-…"}

POST /account/recovery   {"wfs":"default.644a09aa-…","input":{"password":"correct horse battery"}}
201  {"done":true}

POST /account/recovery   {"wfs":"default.644a09aa-…"}
410  {"message":"Invalid or expired workflow state","code":"WF_EXPIRED",…}
```

Without a front end you can let the link point to the trigger itself. Add `@Get('recovery')` next to `@Post('recovery')`: the token is read from the query too. Then the step after the link must only show something, because opening the link already runs it.

### Why it is safe

- **Only the mailbox can go on.** The email carries a new token. The answer in the browser has none, and the old token of the browser answers 410.
- **The link works once.** It can be opened again until the password is set. Then the run is over and the token is dead. This needs a [strategy that stores the state](./state), as `wfState` does.
- **Nobody learns who has an account.** An unknown address gets the same answer, and an email without a link.
- **Opening the link changes nothing.** Mail programs and virus scanners open links to check them. The password changes only when the form is sent.

Limit how often one address and one client can ask for an email, or your server can be used to flood a mailbox. For the client, a decorator of Aooth does this: [`@RateLimit`](https://aooth.moost.org/moost/rate-limit).

## The page that waits

The page that says "check your inbox" has no working token. So it cannot do these three things with the same run:

- **Send the email again.** Start a new run. The older link stays valid until it expires or you [revoke](./state#revoke-a-token) it.
- **Find out whether the link was opened.** Ask your own data instead, for example a record that the last step writes.
- **Take a code from the email.** See the next section.

## Send a code instead of a link

If the customer types a code into the same page, the browser must keep its token. So do not use an outlet for the email. Send the code from an ordinary step, and ask for it with a form:

```ts
import { randomInt } from 'node:crypto'

@Step('send-code')
async sendCode(@WorkflowParam('context') run: CodeContext) {
  run.code = String(randomInt(1_000_000)).padStart(6, '0')
  run.codeExpires = Date.now() + 10 * 60_000
  run.attempts = 0
  await this.mailer.send(run.email, `Your code: ${run.code}`)
}

@Step('check-code')
checkCode(
  @WorkflowParam('context') run: CodeContext,
  @WorkflowParam('input') input?: { code?: string },
) {
  if (input?.code === run.code) return
  if (input && ++run.attempts >= 5) throw new HttpError(429, 'Too many attempts, start again')
  const form = outletHttp({ form: 'code', fields: ['code'] }, input && { error: 'Wrong code' })
  return { ...form, expires: run.codeExpires }
}
```

- Use `randomInt` from `node:crypto`. `Math.random()` can be predicted. Do not use a part of the token as the code either.
- The fifth wrong try throws, which ends the run. The count is safe in the context because the context is stored on the server. It would not be safe in an [encrypted token](./state#keep-the-state-in-the-token), nor with [`restoreOnError`](./state#keep-the-token-after-a-failure).
- `expires` ends the code after ten minutes, however often the form is shown again.
- Limit how many codes one address can ask for. Otherwise a new run gives five new tries.

## Send a link from the server

An approval or an invitation starts on the server, without a request of the person who gets the link. `wf.mint()` starts the workflow, stores it at its first question, and returns the token:

```ts
const { token } = await this.wf.mint({
  wfid: 'orders/approval',
  context: { orderId },
  state: wfState, // the same as in the trigger that takes the link
  ttl: 7 * 24 * 60 * 60_000, // 7 days
})
if (token) {
  await this.mailer.send(manager, `Order ${orderId}: https://shop.example/approve?wfs=${token}`)
}
```

The first step is an ordinary form, and the page behind the link shows it:

```ts
@Step('decide')
decide(
  @WorkflowParam('context') run: { orderId: string; approved?: boolean },
  @WorkflowParam('input') input?: { approved?: boolean },
) {
  if (typeof input?.approved !== 'boolean') {
    return outletHttp({ form: 'approve', orderId: run.orderId })
  }
  run.approved = input.approved
}
```

`token` is `undefined` if the workflow finished without a question. The trigger should accept such a link but never start the workflow: use [`resumeOnly`](./access#start-in-one-place-resume-in-another).

## How long a link works

- `@StepTTL(ms)` on the step that sends sets the lifetime. For `mint()`, `ttl` does. Without them, the `defaultTtl` of the strategy counts.
- The lifetime belongs to the link. Forms behind it do not make it longer, however often they are shown.
- To give the person more time once the link is opened, or to make the emailed link useless from that moment on, call [`renewStateToken()`](./state#give-out-a-new-token).

## Another channel

For SMS, a chat or a webhook, write your own outlet:

```ts
import { outlet, type WfOutlet } from '@moostjs/event-wf'

export const smsOutlet: WfOutlet = {
  name: 'sms',
  tokenDelivery: 'out-of-band', // the client must not see the token // [!code focus]
  async deliver({ target }, token) {
    await sms.send(target!, `Track your order: https://shop.example/track?wfs=${token}`)
    return { response: { sent: true } }
  },
}
```

Add it to `outlets` of the trigger and use it in a step with `return outlet('sms', { target: run.phone })`.

::: danger Set `tokenDelivery`
The default is `'caller'`: the token goes into the answer of the request. If the message is meant for somebody else, the caller could then act in that person's place. Use `'out-of-band'` for every channel that delivers the token itself.
:::

## Next

- [Store paused state](./state): links that are open for days need a real store.
- [Restrict a trigger](./access): separate the start from the link.
- [Testing](./testing#test-a-flow-over-http): this recovery as a test.
