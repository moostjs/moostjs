# Subclassing

Controllers that do the same for different data can share a base class. One thing is special: a subclass does **not** get the decorators of its base class by itself. `@Inherit()` on the subclass turns this on.

```ts
// read.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, Inherit, Injectable, Param } from 'moost'

@Injectable()
class OrdersStore {
  private rows = new Map([['1', { product: 'Keyboard' }]])

  all() {
    return [...this.rows.values()]
  }

  one(id: string) {
    return this.rows.get(id)
  }
}

@Controller()
export class ReadController {
  constructor(protected store: OrdersStore) {}

  @Get('')
  list(): unknown {
    return this.store.all()
  }

  @Get(':id')
  find(@Param('id') id: string): unknown {
    return this.store.one(id)
  }
}

@Inherit()
@Controller('orders')
export class OrdersController extends ReadController {}
```

`OrdersController` is empty and still answers `GET /orders` and `GET /orders/1`.

`@Inherit()` works in the same way for services, and for [interceptor classes](/moost/interceptors#interceptors-as-classes), which then keep their priority and their hooks. It belongs on the subclass, never on the base class.

`@Injectable()` is not inherited by itself either: a service that extends another one needs `@Inherit()`, which keeps the scope of the base, or an `@Injectable()` of its own. Without both, Moost cannot create it: `Class is not Injectable and not Optional`.

## The route-drop trap

::: warning Without `@Inherit()`, the routes of the base class are gone
The app starts, the services are there, but the inherited paths answer 404. Declaring one route again in the subclass does not bring back the others.
:::

Moost warns about it at the start and names the missing handlers:

```text
[moost] OrdersController does not bind the route handler(s) ReadController.list(), ReadController.find() of its ancestor(s) and has no @Inherit() — parent routes are not inherited without it. …
```

## What a subclass gets {#controller-inheritance}

The base class here has a prefix, routes, and a constructor with services:

| Subclass | Prefix | Scope | Constructor arguments | Routes of the base |
|---|---|---|---|---|
| `@Inherit()` | base | base | base | yes |
| `@Inherit() @Controller('own')` | own | base | base | yes, under the own prefix |
| `@Inherit()`, with its own constructor | base | base | own | yes |
| `@Controller('own')` | own | own | base | **no** |
| `@Controller('own')`, with its own constructor | own | own | own | **no** |
| `@Inherit(false) @Controller('own')` | own | own | base | no, on purpose |
| no decorator | – | – | – | **no** |

- Routes that the subclass adds always work.
- The rules go through one level at a time. In a chain of three classes, the class in the middle needs `@Inherit()` too. Otherwise it cuts the chain, and Moost names it in the warning.

## Override a method {#overriding-decorated-methods}

With `@Inherit()` on the class, a method that you override keeps its route and its arguments. What you add comes on top:

```ts
import { Get } from '@moostjs/event-http'
import { Controller, defineBeforeInterceptor, Inherit, Intercept, useLogger } from 'moost'
import { ReadController } from './read.controller'

const audit = Intercept(defineBeforeInterceptor(() => useLogger('audit').info('list')))

@Inherit()
@Controller('customers')
export class CustomersController extends ReadController {
  @audit // still answers GET /customers
  list() {
    return ['Ann']
  }

  @Get('by-id/:id') // replaces GET /customers/:id
  find(id: string) {
    return `Customer ${id}`
  }
}
```

- **Interceptors, guards and pipes add up.** Those of the base class run too, before those of the subclass with the same priority.
- **A route replaces the route of the base.** `find()` answers only `by-id/:id`.
- **An argument without decorators keeps those of the base**, like `id` above. With decorators of its own, it uses only those.
- **Its type counts too**, because [validation](/validation/) goes by it. If the override gives a class or `string`, `number` and so on, that one counts. For `any`, an interface, a union or an array, the type of the base stays, and so does the validation.
- **An override with fewer arguments gets only those.**

To pass on all arguments, take them as `...args`. Decorators and types all come from the base:

```ts
@audit
find(...args: Parameters<ReadController['find']>) {
  return super.find(...args)
}
```

To change one method completely, put `@Inherit(false)` on it. It then has only its own decorators, and without a route decorator it has no route. Interceptors on the **class** still run for it.

You can also put `@Inherit()` on one method, not on the class. Then only this method gets the decorators of the base.

## Interceptors and pipes add up

This is true for the class and for each method, over all levels with `@Inherit()`. So a subclass can add a guard and keep the error format of its base class.

- An interceptor that stands on both levels runs once, with the priority given in the subclass, if it is the same object or class. `@Intercept(makeLogger())` on both levels creates two, and both run.
- A subclass cannot remove an interceptor from the class it extends. If a guard should not apply to all subclasses, put it on the subclasses, or on a class between them.
- Properties with a decorator, such as `@Param('id') id!: string`, add up too.
- Any other class decorator, such as `@Id()` or one of your own, does not add up: the one on the subclass wins. So a subclass with its own `@Provide()` loses the provided values of the base class.
- `@ImportController()` does not add up either. A subclass with imports of its own replaces those of the base.
- Without `@Inherit()`, the subclass has only its own interceptors. **A guard on the base class does not protect such a subclass.**

## Constructors

- **A subclass without a constructor** gets the services of the base class, with `@Inherit()` or with any other decorator on the class.
- **A subclass with a constructor** uses only its own arguments. Repeat `@Inject()` and similar decorators there.
- **A subclass without any decorator** gets nothing, and Moost cannot create it. The warning says `carries no Moost metadata of its own`.
- **A class in the middle without a decorator** cuts the chain: the constructor of the base is called without its services. Moost warns, and if the constructor uses a service at once, `init()` fails with `Cannot read properties of undefined`.

So do not write a constructor only to pass services on.

## Turn the warnings off

The warnings never stop the start. If you leave out routes on purpose, `@Inherit(false)` on the class or the method says so, and there is no warning. To switch them off for the whole app:

```ts
import { Moost } from 'moost'

const app = new Moost({ diagnostics: { inheritance: 'off' } })
```

The default is `'warn'`.

## Next steps

- [Controllers](/moost/controllers#use-one-class-several-times): one class for several paths, without subclasses
- [Interceptors](/moost/interceptors)
- [Custom decorators](/moost/custom-decorators): your own metadata follows the same rules
