# HTTP

`@moostjs/event-http` turns the methods of your controllers into HTTP routes. You describe a route with decorators, take what you need from the request as method parameters, and return the answer.

New to Moost? The [Quick Start](/moost/quick-start) takes you from an empty folder to a running server in five minutes.

## Example

```ts
// src/orders.controller.ts
import { Body, Get, HttpError, Post, Query } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

interface Order {
  id: number
  product: string
}

@Controller('orders')
export class OrdersController {
  private readonly orders: Order[] = [{ id: 1, product: 'Desk lamp' }]

  @Get('')
  list(@Query('product') product?: string) {
    return product ? this.orders.filter((order) => order.product === product) : this.orders
  }

  @Get(':id')
  find(@Param('id') id: string) {
    const order = this.orders.find((o) => o.id === Number(id))
    if (!order) throw new HttpError(404, 'No such order')
    return order
  }

  @Post('')
  create(@Body() body: { product: string }) {
    const order = { id: this.orders.length + 1, product: body.product }
    this.orders.push(order)
    return order
  }
}
```

```ts
// src/main.ts
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { OrdersController } from './orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())

await app.registerControllers(OrdersController).init()
await http.listen(3000)
```

```bash
curl http://localhost:3000/orders/1
# 200 {"id":1,"product":"Desk lamp"}

curl http://localhost:3000/orders/7
# 404 {"statusCode":404,"message":"No such order","error":"Not Found"}

curl -X POST http://localhost:3000/orders -H 'content-type: application/json' -d '{"product":"Chair"}'
# 201 {"id":2,"product":"Chair"}
```

The examples in this area show a controller without its `main.ts`. Register it as above.

## What each page covers

**Requests and responses**

- [Routing](./routing): HTTP methods, parameters, wildcards, and which route wins.
- [Request data](./request): query, headers, cookies, body, and every other decorator that reads the request.
- [File uploads](./uploads): save files without holding them in memory.
- [Responses](./response): status, headers, cookies, streams, event streams.
- [Errors](./errors): answer with an error, hide internal messages, one error format for the whole app.

**Access**

- [Authentication](./auth): check a token, a cookie or an API key, and get the signed-in user in the handler.
- [Guards and roles](./guards): decide what a user may do, and protect the whole app except for public routes.
- [CORS and security headers](./headers): let a browser app on another domain call you.
- [Body limits](./security): how large a request body may be, and how long it may take.

**Going live**

- [Production](./production): build, start, Docker, shutdown.
- [Client address behind a proxy](./client-ip): the visitor's address instead of the proxy's.
- [Compression](./compression): smaller responses with brotli or gzip.
- [Custom server](./custom-server): Express, HTTPS, Bun, Deno.

**More**

- [Static files](./static) and [Proxy requests](./proxy).
- [Call a route from code](./fetch): without a network request.
- [HTTP API](./api): every option, method and decorator. [Benchmarks](./benchmarks).

## Explained elsewhere

These work the same for every kind of event, so they have their own pages: [controllers](/moost/controllers), [dependency injection](/moost/di/), [interceptors](/moost/interceptors), [pipes](/moost/pipes/), [validation](/validation/), [testing](/moost/testing).

A Vue app with server rendering on top of your routes: [SSR quick start](./ssr). API documentation made from your controllers: [Swagger](/swagger/). Ready routes for the tables of a database, with filters and pages: [Atscript DB](https://db.atscript.dev/http/).
