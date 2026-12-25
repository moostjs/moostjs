# Errors and Retries

A step that throws fails the run. A step that throws `StepRetriableError` stops it at this step, and the step can run again later.

## Fail the run

Any ordinary error makes `start()` or `resume()` reject with that error:

```ts
@Step('charge')
charge(@WorkflowParam('context') order: OrderContext) {
  if (!order.customerId) throw new Error('The order has no customer')
}
```

```ts
try {
  await wf.start('orders/checkout', { orderId: 'A-1' })
} catch (error) {
  // the run is over
}
```

You get no state back, so this run cannot go on. Use an ordinary error for what a second try would not change: a missing setting, wrong data, a bug.

## Stop, and try again later

Use `StepRetriableError` when a second try can work: a service does not answer, a card was declined.

```ts
import { Controller } from 'moost'
import { Step, StepRetriableError, WorkflowParam } from '@moostjs/event-wf'
import { CardDeclined, Payments } from './payments'

@Controller('orders')
export class OrderFlow {
  constructor(private payments: Payments) {}

  @Step('charge')
  async charge(
    @WorkflowParam('context') order: { total: number; paid?: boolean },
    @WorkflowParam('input') input?: { card: string },
  ) {
    try {
      await this.payments.charge(order.total, input?.card)
    } catch (error) {
      if (!(error instanceof CardDeclined)) throw error // fails the run
      throw new StepRetriableError( // [!code focus]
        error, // what went wrong [!code focus]
        [{ code: 'CARD_DECLINED' }], // details for the caller [!code focus]
        { fields: ['card'] }, // what the next try needs [!code focus]
      ) // [!code focus]
    }
    order.paid = true
  }
}
```

Only the first argument is needed. A fourth one, `expires`, is a [deadline](./pause-resume#set-a-deadline) in milliseconds.

Now `start()` does not reject. The result is not finished and has an `error`:

```ts
{
  finished: false,
  error: CardDeclined('Card declined'),
  errorList: [{ code: 'CARD_DECLINED' }],
  inputRequired: { fields: ['card'] },
  stepId: '/orders/charge',
  state: { schemaId: '/orders/checkout', context: { … }, indexes: [1] },
  retry: [Function],
}
```

Go on as after a [pause](./pause-resume): store the state and resume it with a new input. The failed step runs again, and the steps before it do not.

```ts
if (!result.finished && result.error) {
  const next = await wf.resume(result.state, { input: { card: '4111 …' } })
}
```

`result.retry(input)` does the same while you still have the result object. A result with an `error` has `retry` and no `resume`. You can try as often as you like, so count the tries yourself if there must be a limit.

Moost does not try again by itself. To wait between tries, run `resume()` from a timer or a job queue. Do not use `expires` for that: it says when the run is thrown away, not when to try again.

## In a run started by a form

With [`handleOutlet()`](./forms) the retriable error becomes an answer to the client:

```ts
throw new StepRetriableError(new Error('The payment service does not answer'), [
  { code: 'GATEWAY' },
])
```

```json
{
  "error": "The payment service does not answer",
  "errorList": [{ "code": "GATEWAY" }],
  "resendInput": false,
  "wfs": "default.79352050-dc9b-4916-a645-973d973b59f6"
}
```

`wfs` is the [token](./forms#what-the-client-does) of the run. A request with it runs the failed step again. The token stays the same between tries. `resendInput` says whether to send the `input` of the failed request again: `true` when the failed step is the one that got it, `false` when an earlier step has used it or there was none. Then send only the token. The status is the usual one, `201` for a POST, so the client has to look at `error`. The message is sent as it is: do not put internals into it.

Leave out the third argument there. It would have to be a form made with `outletHttp()`, any other value answers 500. For an input that is wrong, such as a declined card, do not throw at all: [show the form again](./forms#ask-again-when-the-input-is-wrong).

An ordinary error in such a run ends it. The client gets the error, and every later request with its token answers 410. [`restoreOnError`](./state#keep-the-token-after-a-failure) can keep the token.

## Refuse a step

A [guard](/moost/interceptors) on a step or on the `@Workflow` method can stop a run. If it throws or replies with an error, the step does not run and `start()` or `resume()` rejects. See [Protect a step](./http#protect-a-step).

## Which one to use

| What happened | What to do |
|---|---|
| A bug, a missing setting, broken data | throw an ordinary error |
| Another service does not answer | `StepRetriableError` |
| A card was declined, an input is wrong | `StepRetriableError` with `inputRequired`, or show the form again |
| Too many requests to a service | `StepRetriableError`, and resume later from a job |

## Next

- [Watch runs](./spies): log every step that fails.
- [Pause and resume](./pause-resume): store the state between two tries.
