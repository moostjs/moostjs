# Shutdown

When the app stops, running requests should finish, and open connections to databases, queues and caches should be closed. `@MoostDispose()` marks the method that closes something. `app.disposeOnSignals()` makes sure it is called.

```ts
// orders-db.ts
import { Injectable, MoostDispose } from 'moost'

@Injectable()
export class OrdersDb {
  private connection = { find: (id: string) => ({ id }), close: async () => {} } // your client

  find(id: string) {
    return this.connection.find(id)
  }

  @MoostDispose()
  async close() {
    await this.connection.close()
  }
}
```

```ts
// main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost, Param } from 'moost'
import { OrdersDb } from './orders-db'

@Controller('orders')
class OrdersController {
  constructor(private db: OrdersDb) {}

  @Get(':id')
  find(@Param('id') id: string) {
    return this.db.find(id)
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(OrdersController)
await app.init()
http.listen(3000)
app.disposeOnSignals()
```

Put the method into the class that opened the resource. Moost finds it by itself, in controllers and in every other singleton.

## Graceful shutdown

`app.disposeOnSignals()` listens for the signals `SIGTERM` and `SIGINT` (Ctrl-C). To choose others, pass a list: `app.disposeOnSignals(['SIGTERM'])`. A second call adds its signals to those of the first. It returns a function that stops listening. On a signal:

1. The adapters take no new work. The HTTP server lets running requests finish.
2. Moost waits for [background work](/moost/background-work) that is still running.
3. The `@MoostDispose()` methods run.
4. The process ends with the usual exit code of the signal: 143 for `SIGTERM`, 130 for `SIGINT`. This also works when the app is the first process of a container. Docker's `--init` is not needed for it.

A second signal ends the process at once, so nobody has to press Ctrl-C and wait. Only the first process of a container finishes the shutdown even then. If something fails in between, it is logged, and the process still ends.

To stop the app yourself, for example in a test, call `await app.dispose()`. It does the steps 1 to 3.

::: warning Do not write `process.once('SIGTERM', …)` yourself
Under the [Vite dev server](/webapp/hot-reload), your `main.ts` runs again after each change. Your listener would then be added each time and stop an old app. `disposeOnSignals()` can be called again: it always stops the latest app.
:::

### The time limit

A running request gets 5 seconds to finish. Then its connection is closed, so that the `@MoostDispose()` methods run in any case. To change it, pass the time in milliseconds:

```ts
import { MoostHttp } from '@moostjs/event-http'

const http = new MoostHttp({ disposeTimeout: 3000 })
```

Keep it below the time that your platform waits before it kills the process. For `docker stop` that is 10 seconds.

### End streams and long polls first {#drain-hooks}

An event stream never ends by itself, so it would always take the whole 5 seconds. End it with a hook of the phase `drain`. It runs while the server is waiting for its requests. Several such hooks start together:

```ts
import { Moost } from 'moost'

const streams = new Set<{ end(): void }>()

const app = new Moost()
app.addDisposeHook(() => streams.forEach((stream) => stream.end()), { phase: 'drain' })
```

Only end open streams here. Do not close anything that a running request still needs.

## Rules for `@MoostDispose()` methods

- **Only in singletons.** On a [`FOR_EVENT`](/moost/di/#scopes) controller, `init()` stops with `@MoostDispose is not allowed on a FOR_EVENT controller`. In another `FOR_EVENT` class the method never runs.
- **No arguments, no event.** Take what you need in the constructor. `useRequest()` and similar functions fail.
- **Order.** The methods run one after another, and each is awaited. `@MoostDispose({ priority: -10 })` runs before the default, which is `0`. Use this to stop a consumer before the connection it writes to.
- **Once.** The method runs only once for each instance, even if you call `dispose()` again. A second call returns the promise of the first.
- **Errors do not stop the others.** Each error is logged. At the end `dispose()` rejects with an `AggregateError` that names the methods: `1 dispose hook(s) failed: OrdersDb.close (…)`.
- A class without such a method, but with `[Symbol.asyncDispose]()` or `[Symbol.dispose]()`, is closed through that.

The dev server calls these methods too, each time it replaces an instance after you save a file, and also the functions from `addDisposeHook()`. If the number of open connections grows with every save, a class has no `@MoostDispose()` method.

`dispose()` does not remove the routes, and it does not clear the singletons.

## Programmatic hooks (`app.addDisposeHook`)

For something that no class owns, such as a timer in `main.ts`, add a function:

```ts
import { Moost } from 'moost'

const app = new Moost()

const timer = setInterval(() => app.getLogger('orders').info('still here'), 60_000)
app.addDisposeHook(() => clearInterval(timer), { priority: -10 })
```

It gets the app as its argument and runs together with the `@MoostDispose()` methods, by priority. With the same priority, the methods come first. Errors are handled in the same way. A function that you add after `dispose()` was called does not run.

| Option | Default | Meaning |
|---|---|---|
| `priority` | `0` | lower runs first |
| `phase: 'drain'` | – | [run while the adapters stop](#drain-hooks); `priority` does not count |

## Next steps

- [Background work](/moost/background-work): what runs without a request
- [Startup](/moost/app-init): the opposite
- [Production](/webapp/production): the whole setup of an HTTP server
