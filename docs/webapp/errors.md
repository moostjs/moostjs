# Errors

Throw an `HttpError` and the client gets its status and message.

```ts
import { Get, HttpError, Post } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  find(@Param('id') id: string) {
    throw new HttpError(404, `No order ${id}`)
  }

  @Post(':id/pay')
  pay(@Param('id') id: string) {
    throw new HttpError(409, {
      message: `Order ${id} is already paid`,
      code: 'ORDER_PAID',
      params: { id },
    })
  }
}
```

```bash
curl http://localhost:3000/orders/7
# 404 {"statusCode":404,"message":"No order 7","error":"Not Found"}

curl -X POST http://localhost:3000/orders/7/pay
# 409 {"message":"Order 7 is already paid","code":"ORDER_PAID","params":{"id":"7"},"statusCode":409,"error":"Conflict"}
```

You can throw it anywhere: in a handler, a service, a guard, a pipe. Returning it from a handler does the same.

## The body

`statusCode`, `message` and `error` (the name of the status) are always there. If you pass an object, it needs a `message`, and all its other fields are sent too. Two of them have a fixed meaning:

- `code`: a name for this error that a client can check, in capitals: `ORDER_PAID`. The message may change, the code stays.
- `params`: the values used in the message.

With a [translator](/moost/i18n), the message is translated by its `code` into the language of the request.

The body is JSON. A client that asks for `text/html`, such as a browser, gets a page, and one that asks for `text/plain` gets text. The rules, and how to change the page, are in the [Wooks guide](https://wooks.moost.org/webapp/errors#content-negotiation).

## Unexpected errors

Any other error that you do not catch is a `500`. The log gets the whole error, the client only a neutral text:

```json
{ "statusCode": 500, "message": "Internal Server Error", "error": "Internal Server Error" }
```

The text of such an error may tell more than you want: the address of a database, a file name, a piece of SQL. So throw an `HttpError` whenever the client should know what went wrong.

In an internal tool you may prefer to see the text in the answer. `new MoostHttp({ exposeErrors: true })` sends it.

## Change the body of every error

`transformErrorBody` sees the body of every error before it is sent: thrown errors, unexpected ones, and the `404` for an unknown address. Here it adds an address for questions:

```ts
import { MoostHttp } from '@moostjs/event-http'

export const http = new MoostHttp({
  transformErrorBody: (body) => ({ ...body, help: 'https://status.example.com' }),
})
```

```bash
curl http://localhost:3000/orders/broken
# 500 {"statusCode":500,"message":"Internal Server Error","error":"Internal Server Error","help":"https://status.example.com"}
```

The function gets the body (already translated), the error and the event context. For an unexpected error, `error.cause` is the original. It must not be `async`, and it must return an object with a numeric `statusCode` and a `message`. If it fails, the original body is sent and the problem is logged. It cannot change the status.

## Another format, or a value instead of an error

To answer in a completely different format, use an [error interceptor](/moost/interceptors). Set the status yourself: an answer given by an interceptor counts as a success and would be sent with `200`.

```ts
// src/error-format.ts
import { HttpError } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { defineErrorInterceptor, TInterceptorPriority, useLogger } from 'moost'

export const errorFormat = defineErrorInterceptor((error, reply) => {
  const known = error instanceof HttpError
  if (!known) useLogger('errors').error('Request failed', error)
  useResponse().setStatus(known ? error.body.statusCode : 500)
  reply({ ok: false, reason: known ? error.message : 'Something went wrong' })
}, TInterceptorPriority.BEFORE_ALL)
```

```ts
// src/main.ts
import { Moost } from 'moost'
import { errorFormat } from './error-format'

const app = new Moost()
app.applyGlobalInterceptors(errorFormat)
```

```bash
curl http://localhost:3000/orders/7
# 404 {"ok":false,"reason":"No order 7"}
```

- `BEFORE_ALL` matters. With a later priority, the interceptor does not see what a [guard](./guards) refuses.
- An error that you have answered is not logged any more, so log it yourself.
- It is an ordinary response now, so it is not marked `no-store` (see [Caching](#caching)). Add the header if you need it.
- An `HttpError` has its status in `error.body.statusCode`, not on the error itself.

## Unknown addresses

A request that matches no route goes through the global interceptors and then gets `404 Resource Not Found`. A global logger or error format therefore sees it too. (Not as a [middleware of another app](./custom-server#as-a-middleware-of-express), and not if you pass your own `WooksHttp` to `MoostHttp`.)

## Caching

An error response is sent with `Cache-Control: no-store`. Headers that describe the failed answer (`Cache-Control`, `Expires`, `Content-Type`, …) are dropped, also when you set them with `@SetHeader(…, { when: 'error' })`. All others stay: cookies, CORS headers, `Vary`, `Location`, `Retry-After`, `WWW-Authenticate`, your own.

If an error may be cached, do not throw it. Build the answer:

```ts
import { Get } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { Controller, Param } from 'moost'

@Controller('products')
export class ProductsController {
  @Get(':id')
  find(@Param('id') id: string) {
    useResponse().setStatus(404).setHeader('cache-control', 'public, max-age=60')
    return { message: `No product ${id}` }
  }
}
```

## Next steps

- [Interceptors](/moost/interceptors) and [After and error hooks](/moost/interceptor-hooks)
- [Validation](/validation/): the error body of refused data
- [Translate error messages](/moost/i18n)
