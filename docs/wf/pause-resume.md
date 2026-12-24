# Pause and Resume

A step can stop the run and wait for an answer: from a person, another service, or a job that runs at night. You store the state, and when the answer is there, you resume the run where it stopped.

For a process that is filled in through web forms or email links, use [Forms over HTTP](./forms) instead. It does the storing and resuming of this page for you.

## Wait for input

Return an object with `inputRequired`:

```ts
import { Controller } from 'moost'
import { Step, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'

interface OrderContext {
  orderId: string
  address?: string
}

@Controller('orders')
export class OrderFlow {
  @Workflow('delivery')
  @WorkflowSchema<OrderContext>(['address', 'ship'])
  delivery() {}

  @Step('address')
  address(
    @WorkflowParam('context') order: OrderContext,
    @WorkflowParam('input') input?: { address: string },
  ) {
    if (!input?.address) return { inputRequired: { fields: ['address'] } } // [!code focus]
    order.address = input.address
  }

  @Step('ship')
  ship() {}
}
```

Put anything into `inputRequired` that tells the caller what you need: `true`, a list of fields, a description of a form. Moost passes it on as it is. It must not be `false`, `0` or an empty string: with those the run does not wait.

## Read the result

`start()` gives you a result that is not finished:

```ts
const result = await wf.start('orders/delivery', { orderId: 'A-1' })
```

```ts
{
  finished: false,
  inputRequired: { fields: ['address'] },
  stepId: '/orders/address',
  state: { schemaId: '/orders/delivery', context: { orderId: 'A-1' }, indexes: [0] },
  resume: [Function],
}
```

If you still have this object, for example in a script, go on with `result.resume(input)`:

```ts
if (result.resume) {
  const done = await result.resume({ address: '1 Main St' })
  console.log(done.finished) // true
}
```

## Store the state and resume later

The answer often comes in another request, on another day or in another process. Then store `result.state`. It is plain data: write it as JSON, whole and unchanged, under an id of your own.

```ts
if (!result.finished) {
  await db.pausedOrders.insert({ id: orderId, userId, state: JSON.stringify(result.state) })
}
```

When the answer is there, load the state and resume:

```ts
const row = await db.pausedOrders.takeById(orderId) // read and delete in one operation
const result = await wf.resume(JSON.parse(row.state), { input: { address: '1 Main St' } })
```

Here `db` stands for your own database.

- **Take the state out when you use it.** If two requests read the same state, both runs go on, and the customer pays twice. Read and delete in one operation, such as `DELETE … RETURNING`.
- **Check who resumes.** Compare the stored `userId` with the user of the request.
- **Store the new state** if the run waits again, for example because the next step also has a question.
- **Do not reorder a workflow while runs wait.** The state holds the position in the schema, not the name of the step. If you put a step before the waiting one, stored runs go on at the wrong step. Give the changed workflow a new name, and keep the old one until its runs are over.

::: danger Never take the state from the client
The state decides which workflow goes on, at which step and with which data. A client that can send a state can skip the payment or change the amount. Send the client an id, and keep the state on the server. Where you do not want to store anything, let [Forms over HTTP](./forms) send it as an [encrypted token](./state#keep-the-state-in-the-token).
:::

## Ask several questions

Give each question its own step. The run waits at each of them in turn:

```ts
@WorkflowSchema<OrderContext>(['address', 'gift-text', 'ship'])
```

```ts
let result = await wf.start('orders/delivery', { orderId: 'A-1' })
result = await wf.resume(result.state, { input: { address: '1 Main St' } })
result = await wf.resume(result.state, { input: { text: 'Happy birthday' } })
console.log(result.finished) // true
```

## What happens at a resume

- The waiting step runs again, from its first line, now with the input. Do nothing before `if (!input)` that must not happen twice.
- The steps before it do not run again.
- The conditions around the waiting step are not checked again: neither its own, nor the `condition` or `while` of its group. The steps after it check theirs as usual.
- Only the waiting step gets the input.

## Set a deadline

A step can say how long its answer is worth waiting for. `expires` is a point in time in milliseconds, not a duration:

```ts
return {
  inputRequired: { fields: ['card'] },
  expires: Date.now() + 15 * 60_000, // 15 minutes
}
```

`@StepTTL(15 * 60_000)` on the step does the same each time the step waits.

You find the value in `result.expires`. The workflow engine does not check it: `wf.resume()` accepts an old state. Store the value next to the state and compare it before you resume. With [Forms over HTTP](./forms) this is done for you.

## Next

- [Start from HTTP or the CLI](./http): routes that start and resume, with the check of the user.
- [Forms over HTTP](./forms): several forms on one route.
- [Errors and retries](./errors): stop at a step that failed.
