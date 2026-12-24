# Dependency Injection

You name a class in a constructor, and Moost creates it and passes it in. You never write `new OrdersService(…)` yourself. If that class needs one more argument later, you change only that class, not the code that uses it.

```ts
// orders.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, Injectable, Param } from 'moost'

@Injectable()
export class PricesService {
  private prices: Record<string, number> = { keyboard: 49 }

  priceOf(product: string) {
    return this.prices[product] ?? 0
  }
}

@Injectable()
export class OrdersService {
  constructor(private prices: PricesService) {}

  total(product: string, quantity: number) {
    return this.prices.priceOf(product) * quantity
  }
}

@Controller('orders')
export class OrdersController {
  constructor(private orders: OrdersService) {}

  @Get('total/:product/:quantity')
  total(@Param('product') product: string, @Param('quantity') quantity: string) {
    return this.orders.total(product, Number(quantity))
  }
}
```

`GET /orders/total/keyboard/2` answers `98`. Moost creates `PricesService` first, then `OrdersService`, then the controller. There is no list to add the services to.

- `@Injectable()` lets Moost create a class. Controllers and [interceptor classes](/moost/interceptors#interceptors-as-classes) have it already.
- Import the class with a normal `import`. TypeScript removes an `import type` when it compiles, so Moost would not know the class.
- An interface or a plain value has no class to go by. Give it a name, see [Provide and replace](/moost/di/provide-inject).
- You can also ask for `Moost`, which gives you the running app, and for the adapters you have added, such as `MoostHttp`.

## Scopes

The scope says how long an instance lives.

| Scope | Instances | Set it with |
|---|---|---|
| `SINGLETON` | one, shared by the whole app | `@Injectable()`: this is the default |
| `FOR_EVENT` | a new one for each event: each request, message or command | `@Injectable('FOR_EVENT')` |

With `FOR_EVENT`, a class can keep the data of one event in its properties:

```ts
import { Get } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
import { Controller, Injectable } from 'moost'

@Injectable('FOR_EVENT')
export class CurrentCustomer {
  readonly id = useHeaders()['x-customer'] ?? 'guest'
}

@Injectable('FOR_EVENT')
@Controller('cart')
export class CartController {
  constructor(private customer: CurrentCustomer) {}

  @Get('')
  show() {
    return `Cart of ${this.customer.id}`
  }
}
```

All classes that ask for `CurrentCustomer` during one request get the same instance. The next request gets a new one.

Such a class can also take values with decorators on its properties, such as `@Param('id') id!: string`. See the [example](/moost/controllers#keep-data-of-one-request-in-the-controller) and its [limits](/moost/pipes/#properties-and-constructors).

You need `FOR_EVENT` less often than you may think. [Composables](/moost/#composable) such as `useHeaders()` and the arguments of a handler always belong to the current event, also in a singleton.

::: danger Never put a `FOR_EVENT` class into a singleton
A singleton is created once. It would keep the data of one request and use it for all others, so a visitor could see the data of somebody else. A `FOR_EVENT` class may ask for singletons, but not the other way round.

- For a controller, and for everything it asks for, `init()` stops with `The requested scope "…" isn't registered`.
- A singleton that is first created during an event does not stop when its constructor asks for such a class. It keeps the instance of that event, and Moost logs a warning: `This SINGLETON was created during an event and takes the FOR_EVENT "CurrentCustomer"`.

Make the outer class `FOR_EVENT` too, or [get the instance when you need it](/moost/controller-context#create-an-instance-in-code).
:::

### How long an event lasts

- An HTTP request ends when its handler has finished **and** the response is sent or the client is gone. So you can use `FOR_EVENT` classes while you send a stream.
- An event that starts inside another one has instances of its own. This is true for a [workflow](/wf/http) started by a request, and for each message of a WebSocket. `@Connect()` and `@Disconnect()` of one connection share theirs.

## When singletons are created

`await app.init()` creates the controllers with scope `SINGLETON` and everything they ask for. There is no request at that time: `useRequest()` in a constructor stops `init()` with `Key "http.req" is not set`. For work that must run once at startup, use [`@MoostInit()`](/moost/app-init).

All apps in one process share their singletons. This matters in [tests](/moost/testing#singletons-stay-between-apps).

## Optional dependencies

`@Optional()` gives you `undefined` instead of an error when there is nothing to pass in:

```ts
import { Inject, Injectable, Optional } from 'moost'

@Injectable()
export class ReceiptsService {
  constructor(@Optional() @Inject('footer') private footer?: string) {}

  text(total: number) {
    return `Total: ${total}\n${this.footer ?? ''}`
  }
}
```

## Error messages

The log names the class, the position of the argument, and the way that led there (`Hierarchy: OrdersController → OrdersService → …`).

| Message | Reason |
|---|---|
| `Class is not Injectable and not Optional` | The class has no `@Injectable()`, and nothing provides it. If the message goes on with `Hint: …`, the class was imported with `import type`, or two files import each other. |
| `parameter #0 has type Object` | The class was imported with `import type`, or the type is an interface. |
| `parameter #0 has no emitted design type` | Two files import each other, see [Circular dependencies](/moost/di/circular). |
| `Could not inject "footer" argument` | Nobody [provides](/moost/di/provide-inject) this name to this class. |
| `The requested scope "…" isn't registered` | A singleton asks for a `FOR_EVENT` class, or a [custom scope](/moost/di/scopes) is not defined. |

The second and the third message come from a check of all controllers during `init()`. It lists every constructor argument with a type that cannot be used, and stops the start. With `NODE_ENV=production` it only warns. To choose yourself, set `new Moost({ diagnostics: { paramTypes: 'error' } })`, or `'warn'` or `'off'`.

## Next steps

- [Provide and replace](/moost/di/provide-inject): pass in settings, make instances yourself, use a test double
- [Circular dependencies](/moost/di/circular): two classes that need each other
- [Controller context](/moost/controller-context): create an instance while an event runs
