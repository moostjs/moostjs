# Quick Start

You create an HTTP server with one controller and one service, and see what happens when a request is wrong. It takes about five minutes.

You need Node.js 20.19 or newer (with Node.js 22: 22.12 or newer).

## 1. Create a project

```bash
npm create moost@latest my-app -- --http
```

npm may first ask to install `create-moost`: agree with `y`. Then the command asks three questions, about WebSockets, workflows and a linter. Press Enter for each: you do not need them now. Then start the dev server:

```bash
cd my-app
npm install
npm run dev
```

Open [http://localhost:3000/hello/World](http://localhost:3000/hello/World). You see `Hello World`. If port 3000 is in use, the terminal shows another address.

This answer comes from `src/controllers/app.controller.ts`. The dev server watches your files: leave it running, and each change works as soon as you save.

## 2. Add a service

A service holds data or logic that controllers share. This one keeps the orders in memory.

```ts
// src/orders.service.ts
import { Injectable } from 'moost'

export interface Order {
  id: number
  product: string
  quantity: number
}

@Injectable()
export class OrdersService {
  private orders: Order[] = [{ id: 1, product: 'Keyboard', quantity: 2 }]

  find(id: number) {
    return this.orders.find((order) => order.id === id)
  }

  add(product: string, quantity: number) {
    const order = { id: this.orders.length + 1, product, quantity }
    this.orders.push(order)
    return order
  }
}
```

`@Injectable()` lets Moost create the class and pass it to others.

## 3. Add a controller

```ts
// src/controllers/orders.controller.ts
import { Body, Get, HttpError, Post } from '@moostjs/event-http'
import { Controller, Param } from 'moost'
import { type Order, OrdersService } from '../orders.service'

@Controller('orders')
export class OrdersController {
  constructor(private orders: OrdersService) {}

  @Get(':id')
  getOrder(@Param('id') id: string) {
    const order = this.orders.find(Number(id))
    if (!order) throw new HttpError(404, `Order ${id} not found`)
    return order
  }

  @Post('')
  createOrder(@Body() body: Omit<Order, 'id'>) {
    if (!(body.quantity > 0)) throw new HttpError(400, 'quantity must be at least 1')
    return this.orders.add(body.product, body.quantity)
  }
}
```

- `@Controller('orders')` puts both routes under `/orders`.
- `@Get(':id')` answers `/orders/1`, `/orders/2` and so on. `@Post('')` adds nothing to the path, so it answers `/orders` itself.
- `@Param('id')` gives you the part of the path that stands for `:id`. It is always a string.
- `@Body()` reads the JSON body.
- The constructor asks for `OrdersService`, and Moost passes it in.

Register the controller in `src/main.ts`. Add the import, and add the class to the call that is already there:

```ts
import { OrdersController } from './controllers/orders.controller'

await app.registerControllers(AppController, OrdersController).init()
```

## 4. Try it

Open a second terminal.

```bash
curl localhost:3000/orders/1
```

```json
{"id":1,"product":"Keyboard","quantity":2}
```

```bash
curl localhost:3000/orders -H 'content-type: application/json' -d '{"product":"Mouse","quantity":3}'
```

```json
{"id":2,"product":"Mouse","quantity":3}
```

Now a request that is refused. The error you throw becomes the answer, here with status 400:

```bash
curl localhost:3000/orders -H 'content-type: application/json' -d '{"product":"Mouse","quantity":0}'
```

```json
{"statusCode":400,"message":"quantity must be at least 1","error":"Bad Request"}
```

## Next steps

- [Core Concepts](/moost/): the words the documentation uses, on one page.
- [Validation](/validation/): describe a body once as a type, and Moost checks every field for you.
- [Interceptors](/moost/interceptors): refuse requests without a login, log every request.
- [HTTP overview](/webapp/): routes, request data, responses, errors.

Something other than an HTTP server? Run `npm create moost@latest` without `--http` and choose a WebSocket app, a command-line app, or a Vue app with server-side rendering.
