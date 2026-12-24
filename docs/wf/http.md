# Start from HTTP or the CLI

A workflow does nothing until your code starts it. Inject `MoostWf` where you need it: in a route, a command, a service or a job.

If the process consists of web forms, [Forms over HTTP](./forms) does all of this for you. Use this page when you want your own routes and your own way of storing.

## From a route

```ts
import { randomUUID } from 'node:crypto'
import { Controller, Param } from 'moost'
import { Body, HttpError, Post } from '@moostjs/event-http'
import { MoostWf } from '@moostjs/event-wf'
import { currentUserId } from '../auth'
import type { OrderContext } from './order.flow'
import { PausedOrders } from './paused-orders'

@Controller('orders')
export class OrderController {
  constructor(
    private wf: MoostWf<OrderContext>,
    private paused: PausedOrders,
  ) {}

  @Post('')
  async create(@Body() body: { total: number }) {
    const orderId = randomUUID()
    const result = await this.wf.start('orders/checkout', { orderId, total: body.total })
    if (!result.finished) await this.paused.save(orderId, currentUserId(), result.state)
    return { orderId, finished: result.finished, needs: result.inputRequired }
  }

  @Post(':id/answer')
  async answer(@Param('id') id: string, @Body() input: unknown) {
    const state = await this.paused.take(id, currentUserId()) // only the owner's
    if (!state) throw new HttpError(404, 'No order is waiting under this id')
    const result = await this.wf.resume(state, { input })
    if (!result.finished) await this.paused.save(id, currentUserId(), result.state)
    return { finished: result.finished, needs: result.inputRequired }
  }
}
```

`PausedOrders` is your own table with the columns `id`, `userId` and `state`. `currentUserId()` is your own check of the [login](/webapp/auth). `MoostWf<OrderContext>` gives `result.state.context` its type.

- Name the workflow with the prefix of its controller: `orders/checkout`. An unknown name rejects with `Unknown schemaId: …`.
- Build the first context yourself. Do not pass the body on as a whole: a client could set `paid: true`.
- Send the client an id, [never the state](./pause-resume#store-the-state-and-resume-later).
- `take()` must read and delete in one operation, and only for the right user. If `resume()` then rejects, the run is over. If a second try makes sense, save the stored text again, not the state object: the run has already moved it on.

## Read the request in a step

A run does not know the request that started it. If a step or an interceptor calls something like `useHeaders()`, it fails with `Key "http.req" is not set`. Pass the event on with `current()`:

```ts
import { current } from 'moost'

await this.wf.start('orders/checkout', { orderId, total }, { eventContext: current() }) // [!code focus]
await this.wf.resume(state, { input, eventContext: current() })
```

::: warning Global guards run for steps too
A guard registered with `applyGlobalInterceptors()` also runs for every step. If it reads a header or a cookie, `start()` without `eventContext` fails. Pass it, or let the guard [skip events that are not HTTP](/moost/interceptors).
:::

After a pause the run goes on in **another** request, perhaps of another person. What a step needs from the first request belongs in the context.

`handleOutlet()` passes the request on by itself.

## Protect a step

A step can have its own guard, like a route:

```ts
import { defineBeforeInterceptor, Intercept, TInterceptorPriority } from 'moost'
import { HttpError } from '@moostjs/event-http'

const managerOnly = defineBeforeInterceptor(() => {
  if (!isManager()) throw new HttpError(403, 'Only a manager can approve')
}, TInterceptorPriority.GUARD)

@Step('approve')
@Intercept(managerOnly) // [!code focus]
approve(@WorkflowParam('input') input?: { approved: boolean }) {
  if (!input) return { inputRequired: { fields: ['approved'] } }
}
```

`start()` or `resume()` rejects with the error, and the route answers 403.

The guard runs whenever the step does, also when the step only asks its question. If the person who starts the run is not a manager, put the guard on the route that takes the answer instead. A guard on the `@Workflow` method runs before the first step, at every start and every resume.

## From a command

```ts
import { Controller, Description, Param } from 'moost'
import { Cli, CliOption } from '@moostjs/event-cli'
import { MoostWf } from '@moostjs/event-wf'

@Controller()
export class OrderCommand {
  constructor(private wf: MoostWf) {}

  @Cli('checkout/:orderId')
  async checkout(
    @Param('orderId') orderId: string,
    @Description('Delivery address') @CliOption('address', 'a') address?: string,
  ) {
    let result = await this.wf.start('orders/checkout', { orderId, total: 30 })
    if (result.resume && address) result = await result.resume({ address })
    return result.finished
      ? `Order ${orderId} is paid`
      : `Order ${orderId} waits for: ${JSON.stringify(result.inputRequired)}`
  }
}
```

```
$ node dist/main.js checkout A-1
Order A-1 waits for: {"fields":["address"]}
$ node dist/main.js checkout A-1 --address "1 Main St"
Order A-1 is paid
```

## Register the adapters

The app needs `MoostWf` next to the adapter that starts the runs:

```ts
import { Moost } from 'moost'
import { MoostHttp } from '@moostjs/event-http'
import { MoostWf } from '@moostjs/event-wf'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.adapter(new MoostWf()) // [!code focus]

app.registerControllers(OrderController, OrderFlow)
await app.init()
await http.listen(3000)
```

`MoostWf` is then available for injection everywhere, also in services.

## Next

- [Pause and resume](./pause-resume): what the state is and how to keep it.
- [Forms over HTTP](./forms): one route instead of two, with tokens.
- [Interceptors](/moost/interceptors): guards, logging and error handling for every kind of event.
