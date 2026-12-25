# Testing

A test can send requests through the whole app without opening a port: routes, guards, pipes and errors work as in production. Services such as a database are replaced by simple classes. The examples use [Vitest](https://vitest.dev).

## Set it up

```bash
npm install -D vitest
npx vitest run
```

Vitest finds all files that end with `.spec.ts` or `.test.ts`. A project from [`npm create moost@latest`](/moost/quick-start) needs no configuration:

- Vitest reads your `vite.config.ts`. The plugin `moostVite()` does not start your app there, and the plugin for [`.as` files](/validation/) works in tests too.
- The `tsconfig.json` needs `experimentalDecorators` and `emitDecoratorMetadata`, and its `include` must cover the test files. In a test file that no `tsconfig.json` includes, Vite ignores the two options, and the classes declared there have no handlers, without an error.

## Test a controller {#replace-a-service}

This is the controller:

```ts
// src/orders.controller.ts
import { Get, HttpError } from '@moostjs/event-http'
import { Controller, Injectable, Param } from 'moost'

@Injectable()
export class OrdersStore {
  async find(id: string): Promise<{ id: string; product: string } | undefined> {
    throw new Error('There is no database in this example')
  }
}

@Controller('orders')
export class OrdersController {
  constructor(private store: OrdersStore) {}

  @Get(':id')
  async find(@Param('id') id: string) {
    const order = await this.store.find(id)
    if (!order) throw new HttpError(404, `Order ${id} not found`)
    return order
  }
}
```

The test starts an app with this controller, and replaces the store by a class with fixed data:

```ts
// src/orders.controller.spec.ts
import { MoostHttp } from '@moostjs/event-http'
import { createReplaceRegistry, Injectable, Moost } from 'moost'
import { beforeAll, expect, it } from 'vitest'
import { OrdersController, OrdersStore } from './orders.controller'

@Injectable()
class TestStore {
  async find(id: string) {
    return id === '1' ? { id, product: 'Keyboard' } : undefined
  }
}

const http = new MoostHttp()

beforeAll(async () => {
  const app = new Moost()
  app.adapter(http)
  app.setReplaceRegistry(createReplaceRegistry([OrdersStore, TestStore]))
  app.registerControllers(OrdersController)
  await app.init()
})

it('returns an order', async () => {
  const response = await http.request('/orders/1')
  expect(response!.status).toBe(200)
  expect(await response!.json()).toEqual({ id: '1', product: 'Keyboard' })
})

it('answers 404 for an unknown order', async () => {
  const response = await http.request('/orders/9')
  expect(response!.status).toBe(404)
})
```

- `http.request(path, init?)` takes the same options as `fetch()`: `method`, `headers`, `body`. The result is a normal `Response`. If no route matches, it is `null`, and no interceptor runs. (A real server runs the interceptors of the app then, and answers 404.) More in [Call a route from code](/webapp/fetch).
- The app is built in the test, not imported from `main.ts`, because that file starts a server. Add the global pipes and interceptors that your handlers need.
- To replace a setting, use [`app.setProvideRegistry()`](/moost/di/provide-inject#provide-a-value).
- Tables of Atscript DB need no replacement: run them [in memory](https://db.atscript.dev/adapters/memory).

If a test must see what happened, let the class keep it, and look at it afterwards:

```ts
import { Injectable } from 'moost'

export const sent: string[] = []

@Injectable()
export class TestMailer {
  async send(to: string) {
    sent.push(to)
  }
}
```

## Test a class alone

Services and controllers are normal classes. For their logic you need no app:

```ts
import { expect, it } from 'vitest'
import { OrdersController } from './orders.controller'

it('refuses an unknown order', async () => {
  const controller = new OrdersController({ find: async () => undefined })
  await expect(controller.find('9')).rejects.toThrow('Order 9 not found')
})
```

The decorators do nothing here: no guard and no pipe runs.

A method that calls `useRequest()` or another composable needs a request around it. `prepareTestHttpContext()` makes one:

```ts
import { prepareTestHttpContext, useHeaders } from '@wooksjs/event-http'
import { expect, it } from 'vitest'

const currentCustomer = () => useHeaders()['x-customer'] ?? 'guest'

it('reads the customer from the header', () => {
  const run = prepareTestHttpContext({ url: '/cart', headers: { 'x-customer': 'ann' } })
  expect(run(currentCustomer)).toBe('ann')
})
```

All its options are in [Testing in Wooks](https://wooks.moost.org/webapp/testing).

## One app per test file

Make one app in each test file, and use it for all tests of the file. Vitest runs every file on its own, so the files do not disturb each other. Two apps in one file share more than you expect.

### Singletons stay between apps

A singleton is created once in a process, not once per app. If a second app replaces `OrdersStore` again, `OrdersController` exists already and keeps the store of the first app. No error tells you.

So do not try to change a replacement from test to test. Give the test class data that you can reset:

```ts
import { beforeEach } from 'vitest'

export const rows = new Map<string, { id: string; product: string }>()

beforeEach(() => {
  rows.clear()
  rows.set('1', { id: '1', product: 'Keyboard' })
})
```

`app.dispose()` does not help: it closes the singletons, those of other apps too, but does not remove them. Call it once, in `afterAll()`, if your classes have [`@MoostDispose()`](/moost/app-dispose) methods or if a server is listening.

### Several apps in one process

`new MoostHttp()` puts its routes into a router that the whole process shares. This is on purpose, so that all adapters of one app work together. With two apps, a request to a path that both have goes to the first app. If the handler of the first app throws, that error is lost, and the second app answers.

Moost and the router warn about it:

```text
[moost] A second Moost app binds "http" handlers into the Wooks instance another app already uses …
Route "GET /orders/:id" is already registered by another app on the shared router …
```

To separate them, call `clearGlobalWooks()` before you create each app:

```ts
import { MoostHttp } from '@moostjs/event-http'
import { clearGlobalWooks, Moost } from 'moost'
import { OrdersController } from './orders.controller'

export async function createTestApp() {
  clearGlobalWooks() // the next adapter gets a router of its own
  const app = new Moost()
  const http = app.adapter(new MoostHttp())
  app.registerControllers(OrdersController)
  await app.init()
  return http
}
```

This separates the routes, not the singletons. The app from before keeps its router. `app.dispose()` does not remove routes.

The second warning comes from the logger of the adapter, not from that of the app. Each warning appears once.

::: tip Do not create the HTTP app yourself for this
`new MoostHttp(createHttpApp(options, new Wooks()))` has its own router too. But an HTTP app that you pass in is used as it is, without the [translation](/moost/i18n) of errors and the language from `Accept-Language`.
:::

## Other events

- [WebSocket](/wsapp/testing): a real server and a client.
- [Workflows](/wf/testing): start, pause and resume without a server.
- [CLI](/cliapp/testing): call the method, or run the whole program.

## Next steps

- [Provide and replace](/moost/di/provide-inject)
- [Call a route from code](/webapp/fetch)
