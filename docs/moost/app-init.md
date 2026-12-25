# Startup

`await app.init()` starts the app: it creates the controllers and registers their handlers. `@MoostInit()` marks a method that runs once at this moment, before the first event. Use it to load data, check settings, or open what the app needs.

```ts
// orders.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, MoostInit } from 'moost'

async function loadPrices() {
  return new Map([['keyboard', 49]]) // from a file or a database
}

@Controller('orders')
export class OrdersController {
  private prices = new Map<string, number>()

  @MoostInit()
  async load() {
    this.prices = await loadPrices()
  }

  @Get('price')
  price() {
    return this.prices.get('keyboard')
  }
}
```

```ts
// main.ts
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { OrdersController } from './orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(OrdersController)
await app.init() // waits for load()
http.listen(3000)
```

If the method throws, `init()` fails with the same error. In this example the process then ends, and the server never listens. That is what you want for wrong settings: you see it at once, not at the first request.

If you use Atscript DB, the start is also the time to bring the tables up to date with your models: see [Sync When the App Starts](https://db.atscript.dev/sync/at-startup).

## The order of the start

1. Moost creates the singleton controllers, with everything they ask for, and registers their handlers.
2. The startup methods run, one after another. Each is awaited.
3. The adapters start. With `MoostCli`, the command runs now.

Call `http.listen()` after `await app.init()`. If the server listens earlier, the first requests find no routes.

## Rules for `@MoostInit()` methods

- **Only in registered controllers.** In a service that is only asked for, the method never runs, and nothing tells you. Use [`addInitHook()`](#from-a-service-or-a-library) there.
- **Only in singletons.** On a [`FOR_EVENT`](/moost/di/#scopes) controller, `init()` stops with `@MoostInit is not allowed on a FOR_EVENT controller`.
- **There is no event.** `useRequest()` and similar functions fail. Interceptors do not run.
- **Order.** `@MoostInit({ priority: -10 })` runs before the default, which is `0`. With the same priority, the order of registration counts.
- **Once per registration.** A controller that you register at two prefixes runs its method twice, once for each.

The method can have arguments:

| Argument | Gives |
|---|---|
| `@InjectMoost() app: Moost` | the app |
| `@HandlerPaths('list') paths: string[]` | [where a handler is mounted](/moost/handler-paths) |
| `@Inject('settings') settings: Settings` | a [provided value](/moost/di/provide-inject) |
| `@Const(5)`, `@Resolve(fn)` | any other [resolver](/moost/pipes/#built-in-resolvers) that needs no event |

Pipes that convert or validate do not run for these arguments. An argument without a decorator is `undefined`: ask for services in the constructor.

## A method or the constructor?

The constructor of a controller runs while the other controllers are still being created. There, `app.getControllersOverview()` does not list the controller itself, nor those that follow. In a `@MoostInit()` method the list is complete. A constructor also cannot wait for a promise.

## From a service or a library

`app.addInitHook()` does the same without a decorator. Any class can ask for the app in its constructor:

```ts
import { Injectable, Moost } from 'moost'

@Injectable()
export class RoutesReport {
  constructor(app: Moost) {
    app.addInitHook(
      () => {
        const count = app.getControllersOverview().length
        app.getLogger('routes').info(`${count} controllers`)
      },
      { priority: -10 },
    )
  }
}
```

- These functions and the `@MoostInit()` methods run in one common order, by priority. The function gets the app as its argument.
- You can add one while others are running. It then runs in the same round.
- **After the start** it runs at once, and only that time. An error is then only logged. This happens if the service is created later, during an event.
- Moost does not look for duplicates: a function that you add twice runs twice. Do not add one in the constructor of a `FOR_EVENT` class, or it runs for every event.
- If you call `init()` again, the functions added before the start or during it run again, and so do the `@MoostInit()` methods.

## With the Vite dev server

The dev server starts the app again when you save a file, and may keep singletons whose code did not change. Their `@MoostInit()` method then runs again on the same instance. So write it in a way that a second run does no harm: `this.prices = …`, not `this.prices.push(…)`. See [Hot reload](/webapp/hot-reload).

## Next steps

- [Shutdown](/moost/app-dispose): close what you opened
- [Background work](/moost/background-work): repeat something while the app runs
- [Handler paths](/moost/handler-paths): use the routes of the app at startup
