# Responses

`@SwaggerResponse()` tells what a route answers: the type, the status, the errors.

```ts
// src/controllers/orders.controller.ts
import { Body, Get, HttpError, Post } from '@moostjs/event-http'
import { SwaggerResponse } from '@moostjs/swagger'
import { Controller, Param } from 'moost'
import { CreateOrder, Order } from '../order.as'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  @SwaggerResponse(Order)
  @SwaggerResponse(404, { description: 'There is no such order' })
  async find(@Param('id') id: number) {
    if (id > 100) throw new HttpError(404, 'There is no such order')
    return { id, product: 'Keyboard', quantity: 2 }
  }

  @Post('')
  @SwaggerResponse(Order)
  @SwaggerResponse(409, { description: 'The product is sold out' })
  async create(@Body() order: CreateOrder) {
    return { id: 2, ...order }
  }
}
```

The type is a [type with a schema](/swagger/schemas), or `[Order]` for a list. Use the decorator once for each status.

## Which status is documented

Without a number, `@SwaggerResponse()` describes the status that your server sends when the handler sets none:

| Route | Status |
|---|---|
| `POST` with an answer | 201 |
| any other method with an answer | 200 |

A route that answers nothing sends 204, but Swagger cannot see that: for a method with `: void` it documents 200 or 201. Say it yourself:

```ts
import { Delete } from '@moostjs/event-http'
import { SwaggerResponse } from '@moostjs/swagger'
import { Controller, Param } from 'moost'

@Controller('orders')
export class RemoveOrderController {
  @Delete(':id')
  @SwaggerResponse(204, { description: 'The order is removed' })
  async remove(@Param('id') id: number) {}
}
```

If your handler [sets another status](/webapp/response#status), write the number: `@SwaggerResponse(202, Order)`.

A response may have no type, only a description or headers, as the 404 above. The description is the only required part of a response in OpenAPI. If you leave it out, the standard text of the status is used, such as `Not Found`.

## When you do not need it

If the method has a written return type, that is enough:

```ts
import { Get } from '@moostjs/event-http'
import { Controller, Param } from 'moost'
import { Order } from './order.as'

@Controller('orders')
export class SimpleOrdersController {
  @Get(':id')
  find(@Param('id') id: number): Order {
    return { id, product: 'Keyboard', quantity: 2 }
  }
}
```

This works only for the plain name of a type. From `Promise<Order>`, `Order[]` or `Page<Order>`, TypeScript keeps only `Promise`, `Array` or `Page`. So for `async` methods and lists, always use `@SwaggerResponse()`.

With neither of them, the document shows only a status, without a type.

## All settings of a response

```ts
import { Get } from '@moostjs/event-http'
import { SwaggerResponse } from '@moostjs/swagger'
import { Controller } from 'moost'
import { Order } from './order.as'

@Controller('reports')
export class ReportsController {
  @Get('orders')
  @SwaggerResponse(200, {
    description: 'All orders of this month',
    contentType: 'application/json',
    response: [Order],
    example: [{ id: 1, product: 'Keyboard', quantity: 2 }],
    headers: {
      'X-Total-Count': { type: Number, description: 'Number of all orders', required: true },
    },
  })
  @SwaggerResponse(200, { contentType: 'text/csv', response: { type: 'string' } })
  orders() {
    return []
  }
}
```

| Field | Default | Meaning |
|---|---|---|
| `response` | | the type or the schema |
| `description` | text of the status | when this response is sent |
| `contentType` | `*/*` | with the same status and another content type, both are listed |
| `example` | | an example of this answer |
| `headers` | | for each header: `type` (default a text), `description`, `required`, `example` |

## Examples

Besides the field `example`, you can give the example as the last argument:

```ts
import { Get } from '@moostjs/event-http'
import { SwaggerResponse } from '@moostjs/swagger'
import { Controller } from 'moost'
import { Order } from './order.as'

@Controller('orders')
export class LatestOrderController {
  @Get('latest')
  @SwaggerResponse(Order, { id: 7, product: 'Mouse', quantity: 1 })
  async latest() {
    return { id: 7, product: 'Mouse', quantity: 1 }
  }
}
```

An example that belongs to the type and is shown for every route is described in [Schemas](/swagger/schemas#examples-for-a-type). `@SwaggerExample()` works only on classes, not on a method.

## Next steps

- [Errors](/webapp/errors): what an error answer looks like
- [Links](/swagger/links-callbacks): use a value of the answer in another route
