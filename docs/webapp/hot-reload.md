# Hot Reload

When you save a file, the [Vite plugin](./vite) puts the change to work without a restart. You need no settings. This page is for you if your app holds connections, timers or caches, and you want to know what happens to them.

## What a change does

| You edit | What happens |
|---|---|
| a file that the server imports, a controller for example | the Moost app is replaced on the next request. The open page in the browser stays as it is |
| a component or another file for the browser | Vite updates the page in place. The Moost app is not touched |
| a file that only the [server rendering](./ssr) uses | the next page is rendered with it |
| a file used on both sides | both |

Open [WebSocket](/wsapp/) connections are closed when the app is replaced, so clients that reconnect reach the new code.

To start again from zero, press `r` and Enter in the terminal of the dev server. Every instance is then disposed and created again.

## If your change has an error

Requests to the API, and pages that the server renders, get a `502` with the reason:

```text
Moost app failed to load: No database
```

Without a [`prefix`](./vite#prefix), every request gets this answer.

The same happens when `init()` fails, for example in a [`@MoostInit`](/moost/app-init) hook. Fix the file and save: the next request tries again.

A request never meets an app that is only half started. It waits until `init()` is done, also when your `main.ts` does not wait for it.

## What a reload keeps {#what-a-reload-rebuilds-and-what-it-keeps}

A reload does not create every class again. Take an edit in `orders.controller.ts`:

| Instance | |
|---|---|
| of a class in the edited file, or in a file that imports it | new |
| of a class whose constructor asks for `Moost` or an adapter such as `MoostHttp` | new |
| of a class whose constructor has an [`@Inject()`](/moost/di/provide-inject) parameter | new |
| of a class whose constructor asks for one of the above | new |
| of any other singleton | **kept**, with everything that it holds |

Before an instance is replaced, its [`@MoostDispose`](/moost/app-dispose) hooks run, and so do the functions from `app.addDisposeHook()`. The reload waits for them. If a hook fails, you see a warning and the reload goes on.

## A connection that is opened once per reload

Ask for `Moost` in the constructor, and close the connection in a dispose hook:

```ts
// src/database.ts
import { Injectable, Moost, MoostDispose } from 'moost'

@Injectable()
export class Database {
  private timer = setInterval(() => console.log('ping'), 10_000)

  constructor(_app: Moost) {
    console.log('connected')
  }

  @MoostDispose()
  close() {
    clearInterval(this.timer)
    console.log('closed')
  }
}
```

Every reload now prints `closed`, then `connected`. The classes that use `Database` are created again too. Without the `@MoostDispose` hook, each reload would leave one more timer behind.

## A singleton that survives

A metrics client, or a cache that takes long to fill, should live as long as the process. Do not ask for `Moost`, an adapter or an `@Inject()` value in its constructor, nor for a class that does.

If it is a controller, its `@MoostInit` hook runs again on the same instance after every reload. Write the hook so that a second run does no harm.

You can also decide with `onEject`. It is asked for each instance that has to go because of something in its constructor. Return `false` to keep it:

```ts
moostVite({
  entry: '/src/main.ts',
  onEject: (instance) => instance.constructor.name !== 'Metrics',
})
```

The instance is then not disposed, and still has the old app or the old value from its constructor. You are not asked about classes in edited files, nor when the dev server restarts.

## When something is not replaced or not closed

- **A value from `setProvideRegistry()`**, a database client for example, is not closed by itself. Close it with `app.addDisposeHook()`, or in a `@MoostDispose` hook of a class that injects it.
- **A factory in [`@Provide()`](/moost/di/provide-inject)** runs again after each reload, but an instance that was kept still has the old value.
- **`import type`** hides a class from the plugin. Import the classes that you ask for in a constructor without `type`.
- **A decorator of your own around `@Injectable()`** hides the class too: if you edit its file, the old instance is not disposed. The plugin finds classes in `.ts` files that have `@Injectable()`, `@Controller()` or `@Interceptor()` written on them.
- **Your own `process.on('SIGTERM')`** is added once more with each reload. Use [`app.disposeOnSignals()`](/moost/app-dispose#graceful-shutdown), which does not have this problem.
- **`SIGTERM` in development** also ends Vite, which may not wait for your dispose hooks. Ctrl+C is fine.

## Next steps

- [Shutdown and dispose hooks](/moost/app-dispose)
- [Startup hooks](/moost/app-init)
- [Production Server](./production-server)
