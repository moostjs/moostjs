# Controllers

A controller is a class that groups handlers: the methods that answer requests, messages, commands or workflow steps. `@Controller(prefix)` puts them under a common path.

```ts
// orders.controller.ts
import { Body, Delete, Get, Post } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  private orders = new Map([['1', { product: 'Keyboard' }]])

  @Get('') // GET /orders
  list() {
    return Object.fromEntries(this.orders)
  }

  @Get(':id') // GET /orders/1
  find(@Param('id') id: string) {
    return this.orders.get(id)
  }

  @Post(':id') // POST /orders/2
  save(@Param('id') id: string, @Body() order: { product: string }) {
    this.orders.set(id, order)
    return order
  }

  @Delete(':id') // DELETE /orders/1
  remove(@Param('id') id: string) {
    return { removed: this.orders.delete(id) }
  }
}
```

Without a prefix, `@Controller()` puts the handlers at the root.

::: warning `@Get('')` and `@Get()` are different
`@Get('')` answers the prefix itself, here `/orders`. `@Get()` without an argument takes the name of the method: on a method `recent` it answers `/orders/recent`. The same goes for `@Post()` and the others.
:::

The decorators for handlers come from the adapters. They are described in [HTTP routing](/webapp/routing), [WebSocket handlers](/wsapp/handlers), [CLI commands](/cliapp/commands) and [workflow steps](/wf/steps).

## Register controllers

Add them to the app before `init()`:

```ts
// main.ts
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { OrdersController } from './orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(OrdersController)
await app.init()
http.listen(3000)
```

`registerControllers()` takes any number of controllers, in these forms:

| Form | Path of a `@Controller('orders')` class |
|---|---|
| `OrdersController` | `/orders` |
| `new OrdersController()`, an instance you made | `/orders` |
| `['shop', OrdersController]` | `/shop`: replaces the prefix of the class |
| `{ prefix: 'v1', controllers: [OrdersController] }` | `/v1/orders`: comes before the prefix of the class |
| `{ prefix: 'v1', controllers: [OrdersController], mode: 'replace' }` | `/v1` |

## Nest controllers

`@ImportController()` puts one controller inside another. The paths add up, over as many levels as you like:

```ts
import { Controller, ImportController } from 'moost'
import { OrdersController } from './orders.controller'

@Controller('api')
@ImportController(OrdersController) // /api/orders
@ImportController('purchases', OrdersController) // /api/purchases
export class ApiController {}
```

A string as the first argument replaces the prefix of the imported class.

The app can import controllers too, and have handlers of its own:

```ts
import { Get } from '@moostjs/event-http'
import { ImportController, Moost } from 'moost'
import { OrdersController } from './orders.controller'

@ImportController(OrdersController)
class Server extends Moost {
  @Get('health')
  health() {
    return 'ok'
  }
}

const app = new Server()
```

## Use one class several times

Pass a function that creates the instance, and give each import its own prefix. This is useful for resources that behave the same, for several versions of an API, or for tenants with their own settings.

```ts
import { Get } from '@moostjs/event-http'
import { Controller, ImportController, Moost, Param } from 'moost'

const db: Record<string, Record<string, unknown>> = {
  orders: { '1': { product: 'Keyboard' } },
  customers: { '1': { name: 'Ann' } },
}

@Controller()
class RecordsController {
  constructor(private table: string) {}

  @Get(':id')
  find(@Param('id') id: string) {
    return db[this.table][id]
  }
}

@ImportController('orders', () => new RecordsController('orders'))
@ImportController('customers', () => new RecordsController('customers'))
class Server extends Moost {}
```

`GET /orders/1` and `GET /customers/1` now read different tables. The function may be `async`.

For real tables you do not have to write such a class: Atscript DB has a [controller that serves a table](https://db.atscript.dev/http/), with filters, pages and writes.

::: warning Always give the prefix
Moost never takes the prefix from the arguments of the constructor. Without the first argument, both instances would answer the same paths.
:::

If you import the class itself twice, without a function, both paths share one instance.

## Set a prefix for the whole app

```ts
import { Moost } from 'moost'

const app = new Moost({ globalPrefix: 'api/v1' })
```

Every path now starts with `/api/v1`, whatever form you used to register the controller.

## Keep data of one request in the controller

A controller is created once and shared by all events. So do not store the data of a request in its properties. If you need that, give the controller the scope `FOR_EVENT`: Moost then creates a new instance for each event.

```ts
import { Get } from '@moostjs/event-http'
import { Controller, Injectable, Param } from 'moost'

@Injectable('FOR_EVENT')
@Controller('greet')
export class GreetController {
  @Param('name')
  name!: string

  @Get(':name')
  hello() {
    return `Hello, ${this.name}!`
  }
}
```

The rules for scopes are in [Dependency injection](/moost/di/).

## Read the prefix at runtime

A handler can ask where its controller is mounted, with everything that parents and imports added:

```ts
import { Get } from '@moostjs/event-http'
import { Controller, useControllerContext } from 'moost'

@Controller('orders')
export class OrdersInfoController {
  @Get('where')
  where() {
    return useControllerContext().getPrefix() // '/orders'
  }
}
```

If the class is registered at several prefixes, a handler sees the one of the current event.

What else you can read there, and what works in a constructor, is on the page [Controller context](/moost/controller-context).

## List all routes

After `init()`, `app.getControllersOverview()` tells what is registered:

```ts
import { Moost } from 'moost'

export function printRoutes(app: Moost) {
  for (const controller of app.getControllersOverview()) {
    for (const handler of controller.handlers) {
      for (const { path } of handler.registeredAs) {
        console.log(`${path} → ${controller.type.name}.${handler.method}`)
      }
    }
  }
}
```

During `init()` the list is not complete yet. To use it at startup, read it in a [`@MoostInit()` method](/moost/app-init). To find the path of one method, see [Handler paths](/moost/handler-paths).

## Next steps

- [Pipes and resolvers](/moost/pipes/): get and convert the arguments of a handler
- [Interceptors](/moost/interceptors): protect a controller, log its requests
- [Subclassing](/moost/subclassing): share handlers through a base class
