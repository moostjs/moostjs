# Interceptors

An interceptor runs code around your handlers: before them, after them, or when something throws. Use it for what many handlers need: access checks, logging, one format for all errors.

This one refuses requests without the right key. An interceptor that refuses events is called a guard.

```ts
// api-key.guard.ts
import { HttpError } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
import { defineBeforeInterceptor, TInterceptorPriority } from 'moost'

export const apiKeyGuard = defineBeforeInterceptor(() => {
  const key = process.env.API_KEY
  if (!key || useHeaders()['x-api-key'] !== key) {
    throw new HttpError(401, 'Wrong API key')
  }
}, TInterceptorPriority.GUARD)
```

```ts
// orders.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, Intercept } from 'moost'
import { apiKeyGuard } from './api-key.guard'

@Controller('orders')
export class OrdersController {
  @Get('')
  list() {
    return ['Keyboard', 'Mouse']
  }

  @Get('export')
  @Intercept(apiKeyGuard)
  export() {
    return 'Keyboard;Mouse'
  }
}
```

`GET /orders` works for everybody. `GET /orders/export` answers status 401 without the key.

`useHeaders()` comes from Wooks: `npm install @wooksjs/event-http`. For real logins, Moost has [ready-made guards](/webapp/auth).

## The three hooks

| Hook | Function to define it | Runs | `reply(value)` |
|---|---|---|---|
| before | `defineBeforeInterceptor((reply) => …)` | before the arguments are read | answers with `value`; the handler does not run |
| after | `defineAfterInterceptor((response, reply) => …)` | when the handler has returned | replaces the answer |
| error | `defineErrorInterceptor((error, reply) => …)` | when something threw | answers with `value` instead of the error |

`defineInterceptor({ before, after, error })` puts several in one object. Every hook may be `async`.

This page is about before hooks and about applying interceptors. How to change answers and errors is on the page [After and error hooks](/moost/interceptor-hooks).

## Answer without the handler

Call `reply()` in a before hook to answer right away, here from a cache:

```ts
import { useRequest } from '@wooksjs/event-http'
import { defineInterceptor } from 'moost'

const cache = new Map<string, unknown>()

export const cached = defineInterceptor({
  before(reply) {
    reply(cache.get(useRequest().url ?? ''))
  },
  after(response) {
    cache.set(useRequest().url ?? '', response)
  },
})
```

- `reply(undefined)` is not an answer: the event goes on to the next interceptor and the handler. So a miss in the cache needs no `if`.
- Cache only answers that are the same for everybody. This cache does not look at who is asking.
- You may reply with a promise. Moost waits for it, and the same rule holds for its result. If the promise fails, the event is refused.

## Refuse an event

Throw an error, or call `reply()` with an `Error`. Both refuse the event, whatever its kind:

| Event | What the caller sees |
|---|---|
| HTTP request | the error answer |
| HTTP `@Upgrade` (start of a WebSocket) | the HTTP status of your error; a web page only sees that the connection failed |
| WebSocket `@Connect` | the connection is closed |
| WebSocket `@Message` | an error reply, if the message has an `id` |
| Workflow step or flow | `start()` or `resume()` rejects, no further step runs |
| CLI command | the error is printed, the exit code is 1 |

A handler that returns an `Error` has the same effect.

## Apply an interceptor

To one handler, as above, to all handlers of a controller, or to the whole app:

```ts
import { Controller, Intercept, Moost } from 'moost'
import { apiKeyGuard } from './api-key.guard'
import { requestLogger } from './request-logger'

@Intercept(apiKeyGuard)
@Controller('admin')
export class AdminController {}

const app = new Moost()
app.applyGlobalInterceptors(requestLogger)
```

- They add up: a handler gets those of the app, of its controller and its own.
- An interceptor can serve every kind of event, but its code must fit. `apiKeyGuard` reads an HTTP header, so on a command it throws.
- Interceptors of the app also run for requests that match no route. A guard for the whole app therefore answers 401, not 404, for an unknown path.
- `@Intercept(handler, priority)` overrides the priority in one place.
- A subclass gets the interceptors of its base class only with `@Inherit()`. See [Subclassing](/moost/subclassing).

## Make a decorator

`Intercept()` returns a decorator, so you can give it a name. A function around it takes settings:

```ts
import { HttpError } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
import { defineBeforeInterceptor, Intercept, TInterceptorPriority } from 'moost'
import { apiKeyGuard } from './api-key.guard'

export const RequireApiKey = Intercept(apiKeyGuard)

export const RequireHeader = (name: string) =>
  Intercept(
    defineBeforeInterceptor(() => {
      if (!useHeaders()[name]) throw new HttpError(400, `Header ${name} is missing`)
    }, TInterceptorPriority.GUARD),
  )
```

You use them as `@RequireApiKey` and `@RequireHeader('x-tenant')`, on a handler or a controller. For roles, see [Guards](/webapp/guards).

## Order

Each interceptor has a priority. The before hooks run from the lowest value to the highest. The after and error hooks run **the other way round**.

| `TInterceptorPriority` | Value | Typical use |
|---|---|---|
| `BEFORE_ALL` | 0 | logging, timing, cleanup, one format for all errors |
| `BEFORE_GUARD` | 1 | what a guard needs |
| `GUARD` | 2 | access checks |
| `AFTER_GUARD` | 3 | what needs the logged-in user |
| `INTERCEPTOR` | 4 | everything else |
| `CATCH_ERROR` | 5 | errors of the handler and of pipes |
| `AFTER_ALL` | 6 | changes to the answer, directly after the handler |

Picture layers around the handler. `BEFORE_ALL` is the outer layer: its before hook is the first of all, and its after hook is the last. `AFTER_ALL` is the layer next to the handler, so its after hook runs **first**. For work that must come last, such as cleanup, use `BEFORE_ALL`.

If you give no priority, `defineAfterInterceptor()` uses `AFTER_ALL`, `defineErrorInterceptor()` uses `CATCH_ERROR`, and the others use `INTERCEPTOR`. With the same priority, those of the app come first, then those of the controller, then those of the handler.

::: warning An error interceptor does not see every refusal
When a guard refuses, the interceptors with a higher priority have not started, so their hooks do not run. An error interceptor with the default priority `CATCH_ERROR` never sees the refusals of a `GUARD`. To handle these too, give it the priority `BEFORE_ALL`.
:::

## Interceptors as classes

Write a class when the interceptor needs a service. Mark the methods with `@Before()`, `@After()` or `@OnError()`:

```ts
import { HttpError } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
import { Before, Injectable, Interceptor, TInterceptorPriority } from 'moost'

@Injectable()
class KeysService {
  async isValid(key?: string) {
    return key === 'secret'
  }
}

@Interceptor(TInterceptorPriority.GUARD)
export class KeyGuard {
  constructor(private keys: KeysService) {}

  @Before()
  async check() {
    if (!(await this.keys.isValid(useHeaders()['x-api-key'] as string))) {
      throw new HttpError(401, 'Wrong API key')
    }
  }
}
```

You apply it like the others: `@Intercept(KeyGuard)` or `app.applyGlobalInterceptors(KeyGuard)`.

- The methods can have arguments with resolvers, like a handler. `@Overtake()` gives the `reply` function, `@Response()` the answer or the error ([example](/moost/interceptor-hooks#hooks-in-a-class)).
- By default there is one instance, shared by all events. With `@Interceptor(priority, 'FOR_EVENT')` each event gets a new one, which may keep data in its properties and ask for `FOR_EVENT` classes.
- Pipes that you put on the class work for its constructor arguments and properties too.
- One class has at most one method for each hook. Two `@Before()` methods stop `init()` with an error, and so does a class without any hook. An inherited method counts too, and a subclass may override it.

## Next steps

- [After and error hooks](/moost/interceptor-hooks): change the answer, format errors, log failures
- [Guards](/webapp/guards) and [Authentication](/webapp/auth) for HTTP
- [Event lifecycle](/moost/event-lifecycle): when interceptors run
