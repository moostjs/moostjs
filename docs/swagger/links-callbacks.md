# Links and Callbacks

Two parts of OpenAPI that most APIs do not need. A link says how to use a value of an answer in the next request. A callback describes a request that **your** server sends to an address of the client, often called a webhook.

Both only describe. They do not add links to your answers and do not send anything.

## Links

```ts
import { Get, Post } from '@moostjs/event-http'
import { SwaggerLink, SwaggerResponse } from '@moostjs/swagger'
import { Controller, Param } from 'moost'
import { Order } from './order.as'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  @SwaggerResponse(Order)
  find(@Param('id') id: number) {
    return { id, product: 'Keyboard', quantity: 2 }
  }

  @Post('')
  @SwaggerResponse(Order)
  @SwaggerLink('GetOrder', {
    handler: [OrdersController, 'find'],
    parameters: { id: '$response.body#/id' },
  })
  create() {
    return { id: 2, product: 'Mouse', quantity: 1 }
  }
}
```

This says: take `id` from the answer, and use it as the parameter `id` of `find`. The text `$response.body#/id` is a [runtime expression](https://spec.openapis.org/oas/v3.1.0#runtime-expressions) of OpenAPI.

A link needs exactly one of these targets:

| Field | Target |
|---|---|
| `handler: [Class, 'method']` | a method of a controller. The best choice, because it follows changes of the path and the id |
| `operationId: 'getOrder'` | an [operation id](/swagger/operations#operation-ids) |
| `operationRef: '#/paths/~1orders~1{id}/get'` | a place in this or another document |

::: warning A wrong method name is not reported
If the controller is not registered or has no such method, the link is left out without a message.
:::

The other fields are optional:

| Field | Meaning |
|---|---|
| `parameters` | values for the parameters of the target, as runtime expressions |
| `requestBody` | runtime expression for the body of the target |
| `description` | text for the reader |
| `server` | `{ url, description? }`, if the target is on another server |

The link belongs to the [normal status](/swagger/responses#which-status-is-documented) of the route: 201 for `POST`, 200 for other methods, or 204 if you documented that one instead. For another status, put the number first: `@SwaggerLink(202, 'GetOrder', { … })`. Several links are possible.

## Callbacks

```ts
import { Body, Post } from '@moostjs/event-http'
import { SwaggerCallback } from '@moostjs/swagger'
import { Controller } from 'moost'
import { OrderPaid, Subscription } from './webhooks.as'

@Controller('webhooks')
export class WebhooksController {
  @SwaggerCallback('orderPaid', {
    expression: '{$request.body#/callbackUrl}',
    requestBody: OrderPaid,
    description: 'Sent when an order is paid',
  })
  @Post('')
  subscribe(@Body() subscription: Subscription) {
    return { subscribed: subscription.callbackUrl }
  }
}
```

```atscript
// webhooks.as
export interface Subscription {
    callbackUrl: string
}

export interface OrderPaid {
    orderId: number
    paidAt: string
}
```

This says: after `POST /webhooks`, your server sends an `OrderPaid` to the address that the client gave in `callbackUrl`.

| Field | Default | Meaning |
|---|---|---|
| `expression` | required | where the address comes from, as a runtime expression in `{ }` |
| `requestBody` | | [type or schema](/swagger/schemas#all-accepted-types) of what you send |
| `method` | `'post'` | HTTP method that you use |
| `contentType` | `'application/json'` | content type of what you send |
| `description` | | text for the reader |
| `responseStatus` | `200` | the status that you expect from the client |
| `responseDescription` | `'OK'` | text for this status |

Use the decorator several times for several callbacks.

## Next steps

- [Responses](/swagger/responses)
- [Request data](/webapp/request)
