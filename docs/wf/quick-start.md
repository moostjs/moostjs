# Workflows Quick Start

You build a checkout that reserves the goods, waits for an address, and then charges the customer. It takes about five minutes.

## 1. Create a project

```bash
npm create moost@latest shop -- --http --wf
cd shop
npm install
```

Press Enter for the questions the command asks. The project has an example of its own in `src/workflow`. You can leave it there.

## 2. Write the workflow

```ts
// src/orders/order.flow.ts
import { Controller } from 'moost'
import { Step, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'

export interface OrderContext {
  orderId: string
  total: number
  reserved?: boolean
  address?: string
  paid?: boolean
}

@Controller('orders')
export class OrderFlow {
  @Workflow('checkout')
  @WorkflowSchema<OrderContext>(['reserve', 'address', 'charge'])
  checkout() {} // stays empty: the work is in the steps

  @Step('reserve')
  reserve(@WorkflowParam('context') order: OrderContext) {
    order.reserved = true
  }

  @Step('address')
  address(
    @WorkflowParam('context') order: OrderContext,
    @WorkflowParam('input') input?: { address: string },
  ) {
    if (!input?.address) {
      return { inputRequired: { fields: ['address'] } } // wait here
    }
    order.address = input.address
  }

  @Step('charge')
  charge(@WorkflowParam('context') order: OrderContext) {
    order.paid = true
  }
}
```

- `@WorkflowSchema` lists the steps in their order.
- The **context** is the order. Each step changes it, and the next step sees the change.
- `address` runs twice. The first time there is no input, so it asks for one and the run waits. The second time it gets the answer.

## 3. Call it from two routes

One route starts the workflow, the other brings the address.

```ts
// src/orders/order.controller.ts
import { randomUUID } from 'node:crypto'
import { Controller, Param } from 'moost'
import { Body, HttpError, Post } from '@moostjs/event-http'
import { MoostWf, type TFlowOutput } from '@moostjs/event-wf'
import type { OrderContext } from './order.flow'

type Output = TFlowOutput<OrderContext, unknown, unknown>

@Controller('orders')
export class OrderController {
  private paused = new Map<string, Output['state']>() // a database table in a real app

  constructor(private wf: MoostWf<OrderContext>) {}

  @Post('')
  async create(@Body() body: { total: number }) {
    const orderId = randomUUID()
    return this.answer(await this.wf.start('orders/checkout', { orderId, total: body.total }))
  }

  @Post(':id/address')
  async address(@Param('id') id: string, @Body() input: { address: string }) {
    const state = this.paused.get(id)
    if (!state) throw new HttpError(404, 'No order is waiting under this id')
    this.paused.delete(id)
    return this.answer(await this.wf.resume(state, { input }))
  }

  private answer(result: Output) {
    const { orderId, paid } = result.state.context
    if (result.finished) return { orderId, paid }
    this.paused.set(orderId, result.state)
    return { orderId, needs: result.inputRequired }
  }
}
```

The state of the waiting run stays on the server. The client gets only the order id.

Register both classes in `src/main.ts`. Add the imports, and add the classes to the call that is already there:

```ts
import { OrderController } from './orders/order.controller'
import { OrderFlow } from './orders/order.flow'

await app.registerControllers(AppController, WfController, OrderController, OrderFlow).init()
```

## 4. Try it

```bash
npm run dev
```

In a second terminal (if port 3000 is in use, `npm run dev` shows another address: take that one):

```bash
curl localhost:3000/orders -H 'content-type: application/json' -d '{"total":30}'
```

```json
{"orderId":"569d48ec-9f2f-42ba-a553-e63ebcf520d4","needs":{"fields":["address"]}}
```

The goods are reserved and the run waits. Send the address, with the id from your own answer:

```bash
curl localhost:3000/orders/569d48ec-9f2f-42ba-a553-e63ebcf520d4/address \
  -H 'content-type: application/json' -d '{"address":"1 Main St"}'
```

```json
{"orderId":"569d48ec-9f2f-42ba-a553-e63ebcf520d4","paid":true}
```

The run went on where it had stopped: `address` took the input and `charge` ran. `reserve` did not run again. Send the address once more and you get a 404, because no order waits any longer.

## Next steps

- [Steps](./steps): what a step can read and return.
- [Schemas](./schemas): conditions and loops.
- [Pause and resume](./pause-resume): store the state so that it survives a restart.
- [Forms over HTTP](./forms): one route for a process with many forms, without writing the storing and resuming yourself.
