# Background Work

`app.runDetached()` runs a function on its own, without anybody waiting for it. Use it for work after the answer, such as sending an email, and for work that repeats, such as cleaning up every minute.

```ts
// orders.controller.ts
import { Body, Post } from '@moostjs/event-http'
import { Controller, Injectable, Moost } from 'moost'

@Injectable()
export class Mailer {
  async sendReceipt(email: string) {
    // takes two seconds
  }
}

@Controller('orders')
export class OrdersController {
  constructor(
    private app: Moost,
    private mailer: Mailer,
  ) {}

  @Post('')
  create(@Body() order: { email: string }) {
    void this.app.runDetached('receipt', () => this.mailer.sendReceipt(order.email))
    return { ok: true }
  }
}
```

The client gets its answer at once. The email goes out afterwards.

`runDetached(name, fn, options?)` is better than a call without `await`, for three reasons:

- **An error cannot end the process.** It is logged under the name: `Detached run "receipt" failed: …`. The promise never rejects. It gives the result of the function, or `undefined` if it failed.
- **A shutdown waits for it.** [`app.dispose()`](/moost/app-dispose) lets the work finish before it closes your database.
- **It is an event of its own.** The function can use `FOR_EVENT` classes through [`useControllerContext().instantiate()`](/moost/controller-context#create-an-instance-in-code) and `useLogger()`. [OpenTelemetry](/otel/) shows it as `DETACHED receipt`.

The request is not available inside: `useRequest()` and `useHeaders()` fail. Read what you need before, and use it in the function, like `order.email` above.

The option `logger` sets another [logger](/moost/logging) for this run. The default is `app.getLogger(name)`.

::: warning This is not a job queue
Nothing is saved or tried again. If the process crashes, the work is lost. For jobs that must not get lost, use a real queue, such as [`@prostojs/redisjm`](https://github.com/prostojs/redisjm) on Redis, and stop its consumer in a [`@MoostDispose()`](/moost/app-dispose) method.
:::

## Repeat something

Start the timer when the app [starts](/moost/app-init), and stop it when the app [stops](/moost/app-dispose):

```ts
// main.ts
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'

async function removeOldCarts() {
  // delete carts that nobody touched for a week
}

const app = new Moost()
const http = app.adapter(new MoostHttp())

app.addInitHook(() => {
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    await app.runDetached('old-carts', removeOldCarts)
    running = false
  }, 60_000)
  app.addDisposeHook(() => clearInterval(timer), { phase: 'drain' })
})

await app.init()
http.listen(3000)
app.disposeOnSignals()
```

- The check with `running` skips a turn while the last one is still busy. Without it, slow runs overlap, and a shutdown could wait forever, because there is always one left.
- `phase: 'drain'` stops the timer at the beginning of the shutdown.
- Every process runs its own timer. If your app runs in several processes, make sure that a second run does no harm.

Once the [`@MoostDispose()`](/moost/app-dispose) methods have started, `runDetached()` starts nothing more. It logs `Detached run "old-carts" not started: the app is being disposed` and gives `undefined`.

## Next steps

- [Shutdown](/moost/app-dispose)
- [Logging](/moost/logging)
- [Workflows](/wf/): processes with several steps that can pause and continue
