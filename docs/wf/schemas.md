# Schemas

The schema of a workflow lists its steps and says when each one runs. It is the array in `@WorkflowSchema`. This one has a condition, an early end and a loop:

```ts
import { Controller } from 'moost'
import { Workflow, WorkflowSchema } from '@moostjs/event-wf'

interface OrderContext {
  total: number
  attempts: number
  approved?: boolean
  paid?: boolean
}

@Controller('orders')
export class OrderFlow {
  @Workflow('checkout')
  @WorkflowSchema<OrderContext>([
    'reserve',
    { condition: (order) => order.total > 1000, id: 'approve' },
    { break: (order) => order.approved === false }, // refused: end here
    { while: (order) => !order.paid && order.attempts < 3, steps: ['charge'] },
    { condition: (order) => !order.paid, steps: ['release', 'tell-support'] },
  ])
  checkout() {}

  // …the steps
}
```

The type argument, `OrderContext`, gives `order` its type in every condition. Steps are named by their [id](./steps#step-ids-and-the-controller-prefix).

The parts are explained one by one below. All forms of an item are in the [API](./api#tworkflowschema-t).

## Run a step under a condition

```ts
{ condition: (order) => order.total > 1000, id: 'approve' }
```

The function gets the context. If the condition does not hold, the step is skipped and the run goes on with the next item. A condition may be `async`.

## Group steps

Put steps in `steps` to give them one condition:

```ts
{ condition: (order) => !order.paid, steps: ['release', 'tell-support'] }
```

The condition is checked once, before the group. Groups can hold groups.

## Repeat steps

```ts
{ while: (order) => !order.paid && order.attempts < 3, steps: ['charge'] }
```

The condition is checked before each round. The steps must change something that ends the loop.

A loop may run 10,000 rounds without a pause. One more fails the run, so that a loop that never ends cannot hang the server. Change the limit with `maxRounds` next to `while`. After a pause the count starts again.

## Leave a loop, a group or the workflow

`break` and `continue` are items of their own, with a condition:

```ts
@WorkflowSchema<PackingContext>([
  {
    while: (box) => box.items.length > 0,
    steps: [
      'pack-item',
      { break: (box) => box.full }, // leave the loop
      { continue: (box) => box.plain }, // no label: go to the next round
      'print-label',
    ],
  },
  'close-box',
])
```

Both act on the `steps` list they stand in:

- In a loop, `break` ends the loop and `continue` starts the next round.
- In a group inside a loop, both end only that group. The round goes on after it.
- At the top level of the schema, `break` ends the workflow. The run counts as finished.

## Give a step its input

A schema can pass an input to a step, for example to use one step in two ways:

```ts
@WorkflowSchema([
  { id: 'notify', input: { channel: 'email' } },
  { id: 'notify', input: { channel: 'sms' } },
])
```

The step reads it like any other input:

```ts
@Step('notify')
notify(@WorkflowParam('input') input: { channel: 'email' | 'sms' }) {
  console.log(`Sending an ${input.channel}`)
}
```

If the step also gets an input from `start()` or `resume()`, that one wins. Two objects are merged, field by field.

A step with an input in the schema always has one, so it cannot use `if (!input)` to find out whether it has to ask. Check for the field you wait for.

## Conditions as strings

Every condition can also be a string with an expression. The fields of the context are its variables:

```ts
{ condition: 'total > 1000', id: 'approve' }
```

Two things to know:

- A field that the context does not have is an error, not `false`: `total is not defined`, and the run fails. Give every field you name a value when you [start the workflow](./http).
- The string is run as JavaScript. Never build it from something a user has written.

## What a resume checks again

When a waiting run goes on, the conditions around the waiting step are not checked again. See [Pause and resume](./pause-resume#what-happens-at-a-resume).

## Next

- [Pause and resume](./pause-resume): wait for an answer inside a schema.
- [Errors and retries](./errors): let a failed step run again.
- [Watch runs](./spies): see which conditions held.
