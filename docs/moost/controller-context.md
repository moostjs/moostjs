# Controller Context

`useControllerContext()` tells which controller and which method handle the current event. It can also read what their decorators say, and create instances. You need it in code that works for many handlers: interceptors, pipes and services.

```ts
// audit.ts
import { defineBeforeInterceptor, useControllerContext, useLogger } from 'moost'

export const audit = defineBeforeInterceptor(() => {
  const { getRoute, getMethodMeta } = useControllerContext()
  useLogger('audit').info(`${getRoute()}: ${getMethodMeta()?.description ?? 'no description'}`)
})
```

```ts
// orders.controller.ts
import { Delete } from '@moostjs/event-http'
import { Controller, Description, Intercept } from 'moost'
import { audit } from './audit'

@Intercept(audit)
@Controller('orders')
export class OrdersController {
  @Delete(':id')
  @Description('Removes an order')
  remove() {
    return { ok: true }
  }
}
```

`DELETE /orders/7` logs `/orders/:id: Removes an order`.

## What it gives you

| Function | Returns |
|---|---|
| `getController()` | the instance of the controller |
| `getMethod()` | the name of the method |
| `getRoute()` | the full path of the handler, as declared: `/orders/:id` |
| `getPrefix()` | the path of the controller, with all parents: `/orders` |
| `getControllerMeta()` | the [metadata](/moost/custom-decorators) of the class |
| `getMethodMeta(name?)` | the metadata of this method, or of another one of the controller |
| `getParamsMeta()` | the metadata of the arguments, as a list |
| `getPropMeta(name)` | the metadata of a property |
| `getPropertiesList()` | the names of the properties with decorators |
| `getScope()` | the [scope](/moost/di/#scopes) of the controller |
| `instantiate(Class)` | a promise of an [instance](#create-an-instance-in-code) |

- The metadata can be `undefined`. The two lists can be empty.
- Compare the scope only with `'FOR_EVENT'`. For a singleton you get `true` or `'SINGLETON'`.
- Outside of an event, the call fails with `No active event context`.
- In the constructor of a singleton controller, only `getPrefix()` is about this controller. If it is registered at several prefixes, you get the first. In the constructor of a `FOR_EVENT` controller, `getPrefix()` throws `Key "controller.prefix" is not set`.
- For a request without a matching route, the interceptors of the app run with the app as the controller. The method and the route are then `''`.

## Create an instance in code

Usually you ask for a class in the constructor. Use `instantiate()` when you know only during the event which class you need, when a singleton needs a `FOR_EVENT` class, or in an interceptor that is a function:

```ts
import { Get } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
import { Controller, Injectable, useControllerContext } from 'moost'

@Injectable('FOR_EVENT')
class CurrentCustomer {
  readonly id = useHeaders()['x-customer'] ?? 'guest'
}

@Injectable()
class DiscountService {
  async percent() {
    const customer = await useControllerContext().instantiate(CurrentCustomer)
    return customer.id === 'guest' ? 0 : 10
  }
}

@Controller('discount')
export class DiscountController {
  constructor(private discounts: DiscountService) {}

  @Get('')
  show() {
    return this.discounts.percent()
  }
}
```

`instantiate()` follows the same rules as a constructor: [scopes](/moost/di/#scopes), and what the controller [provides or replaces](/moost/di/provide-inject). A class without `@Injectable()` is refused with `Class is not Injectable and not Optional`.

`instantiate(MoostHttp)` gives you the adapter of the app, and the same works for the other adapters. If Moost warns here about "another copy of its package", the package is installed or bundled twice. Remove the second copy.

## Run code as another controller

Sometimes a handler uses the logic of another controller, and this logic looks at the controller context, for example to check permissions. `withControllerContext()` runs a function as if the event had gone to that controller:

```ts
import { Get } from '@moostjs/event-http'
import { Controller, Description, useControllerContext, withControllerContext } from 'moost'

@Controller('invoices')
export class InvoicesController {
  @Get('')
  @Description('invoices:read')
  list() {
    return this.permission()
  }

  permission() {
    return useControllerContext().getMethodMeta()?.description
  }
}

@Controller('dashboard')
export class DashboardController {
  @Get('')
  async show() {
    const invoices = await useControllerContext().instantiate(InvoicesController)
    return withControllerContext(invoices, 'list', () => invoices.permission())
  }
}
```

`GET /dashboard` answers `invoices:read`. What the function changes in the event, such as values it sets, is gone afterwards. The event of the caller stays as it was.

| Option | Default | Meaning |
|---|---|---|
| `shareScope` | `true` | the function uses the `FOR_EVENT` instances of the current event. With `false` it gets new ones, which are dropped at the end |
| `isolate` | – | a list of [composables](/moost/#composable). A composable keeps its result for the whole event. Those in the list start empty inside, and do not see the results of the caller |
| `route`, `prefix` | `''`, – | what `getRoute()` and `getPrefix()` return inside |

- Call it while a handler of Moost is running.
- The interceptors and pipes of the other controller do not run. To call a route with everything around it, use [`http.invoke()`](/webapp/fetch).

`forkEventContext({ isolate })` makes only the copy of the event, without a controller. You run code in it with `run(copy, fn)`. `FOR_EVENT` classes are not available there.

## Read it cheaply

For code that runs on every request and needs only the names, `getControllerContext()` returns a plain object, or `undefined` if no handler is known yet:

```ts
import { defineBeforeInterceptor, getControllerContext } from 'moost'

export const trace = defineBeforeInterceptor(() => {
  const handler = getControllerContext<object>()
  if (handler?.method) {
    console.log(`${handler.instance.constructor.name}.${handler.method} at ${handler.route}`)
  }
})
```

It has the fields `instance`, `method`, `route` and `prefix`. Do not change them. Outside of an event it throws, like every composable.

## Next steps

- [Custom decorators](/moost/custom-decorators): write the metadata that you read here
- [Interceptors](/moost/interceptors)
- [Handler paths](/moost/handler-paths): the path of any handler
