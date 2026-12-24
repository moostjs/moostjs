# Steps

A step is one piece of work in a workflow: a controller method with `@Step`. The [schema](./schemas) says when it runs.

```ts
import { Controller } from 'moost'
import { Step, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'

interface OrderContext {
  orderId: string
  reserved?: boolean
}

@Controller('orders')
export class OrderFlow {
  @Workflow('checkout')
  @WorkflowSchema<OrderContext>(['reserve'])
  checkout() {}

  @Step('reserve')
  reserve(@WorkflowParam('context') order: OrderContext) {
    order.reserved = true
  }
}
```

Without a name, `@Step()` and `@Workflow()` use the name of the method. A step may be `async`.

## Read the context and the input

`@WorkflowParam` gives a parameter its value:

- `@WorkflowParam('context')` is the object that belongs to the run. All steps share it: what one step changes, the next one sees. You pass the first version to [`wf.start()`](./http), and find the last one in `result.state.context`.
- `@WorkflowParam('input')` is the answer the run was started or resumed with.

::: warning The input goes to one step only
Only the first step that runs after a `start()` or `resume()` gets the input. For the steps after it, `input` is `undefined`. Copy what later steps need into the context.
:::

The input often comes from a client. Check it before you use it, by hand or with a [validation pipe](/validation/).

The other values (`'resume'`, `'stepId'`, `'schemaId'`, `'indexes'`, `'state'`) are in the [API](./api#workflowparam-name).

::: tip Keep the context plain
While a run waits, its state is stored as JSON. A `Date` comes back as a string, and a `Map` or an instance of a class loses its content. Store strings, numbers, booleans, arrays and plain objects.
:::

## Put the context in a property

When every step of a class needs the context, inject it once. The class must then be created anew for each run, with `@Injectable('FOR_EVENT')`:

```ts
import { Controller, Injectable } from 'moost'
import { Step, WorkflowParam } from '@moostjs/event-wf'

@Injectable('FOR_EVENT') // [!code focus]
@Controller('orders')
export class OrderFlow {
  @WorkflowParam('context') // [!code focus]
  order!: OrderContext // [!code focus]

  @Step('reserve')
  reserve() {
    this.order.reserved = true
  }

  @Step('charge')
  charge() {
    this.order.paid = true
  }
}
```

One instance serves all steps of one `start()` or `resume()`.

- Without `FOR_EVENT` the app does not start: `Could not inject prop "order" … Key "WF.schemaId" is not set`.
- Keep HTTP routes out of such a class. A request is not a workflow run, so each route answers 500, with the same `Key "WF.schemaId" is not set` in the log.

## Step ids and the controller prefix

The prefix of the controller belongs to the id of a step and of a workflow. In `@Controller('orders')`, `@Step('reserve')` has the id `/orders/reserve`, and `@Workflow('checkout')` is started as `orders/checkout`.

In a schema, an id **without** a leading `/` gets the prefix of the workflow's own controller. So `'reserve'` above means `/orders/reserve`. For a step of another controller, write the full id **with** the `/`:

```ts
@Controller()
export class SharedSteps {
  @Step('notify')
  notify(@WorkflowParam('context') order: { orderId: string }) {
    console.log(`Order ${order.orderId} is on its way`)
  }
}

@Controller('orders')
export class ShippingFlow {
  @Workflow('ship')
  @WorkflowSchema(['pack', '/notify']) // [!code focus]
  ship() {}

  @Step('pack')
  pack() {}
}
```

Any number of workflows can use the same step. Both controllers must be registered. An id that no step has stops the app at the start: `Step "/orders/notify" not found.`

Step ids must be unique in the app. If two steps have the same id, the first one wins and the log has a warning. `new MoostWf({ strictStepIds: true })` turns the warning into an error, which is a good setting for CI.

## Steps and workflows with parameters

An id may hold parameters, written as in a [route](/webapp/routing). Read those of a step with `@Param`:

```ts
import { Param } from 'moost'

@Step('notify/:channel(email|sms)')
notify(@Param('channel') channel: 'email' | 'sms') {
  console.log(`Sending an ${channel}`)
}
```

In the schema you write the real value: `'notify/email'`.

A workflow can have parameters too. Its steps read them with `useWfState().flowParams()`, because `@Param` in a step gives the parameters of that step:

```ts
import { Step, useWfState, Workflow, WorkflowSchema } from '@moostjs/event-wf'

@Workflow('export/:format')
@WorkflowSchema(['write'])
export() {}

@Step('write')
write() {
  const { format } = useWfState().flowParams<{ format: string }>()
  console.log(`Writing ${format}`)
}
```

Start it with `wf.start('orders/export/csv', {})`. The parameters are still there after a pause.

## What a step can return

| A step | The run |
|---|---|
| returns nothing | goes on with the next step |
| returns `{ inputRequired: … }` | [waits for input](./pause-resume) |
| returns `outletHttp(…)` or `outletEmail(…)` | waits for the answer to a [form](./forms) or an [email](./email-links) |
| throws `StepRetriableError` | [stops at this step](./errors), which can run again |
| throws any other error | fails: `start()` or `resume()` rejects |

An `Error` that a step returns counts as thrown. Any other value is ignored. To pass data on, write it into the context.

## The workflow method

The method with `@Workflow` can stay empty. If it has a body, it runs before the steps, at every start and every resume. An [interceptor](/moost/interceptors) on it works in the same way, so a guard there protects the whole workflow.

## Next

- [Schemas](./schemas): conditions and loops.
- [Pause and resume](./pause-resume): wait for an answer.
- [Dependency injection](/moost/di/): use services in your steps.
