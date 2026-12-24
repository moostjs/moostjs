# After and Error Hooks

An after hook runs when the handler has returned. An error hook runs when something threw. Both can replace the answer. The basics are on the page [Interceptors](/moost/interceptors).

## Change the answer

```ts
// envelope.ts
import { defineAfterInterceptor } from 'moost'

export const envelope = defineAfterInterceptor((response, reply) => {
  reply({ data: response, sentAt: new Date().toISOString() })
})
```

With `@Intercept(envelope)`, a handler that returns `['Keyboard']` answers `{"data":["Keyboard"],"sentAt":"…"}`. If you do not call `reply()`, the answer stays as it is.

## Give all errors one format

```ts
// error-format.ts
import { HttpError } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { defineErrorInterceptor, TInterceptorPriority } from 'moost'

export const errorFormat = defineErrorInterceptor((error, reply) => {
  const known = error instanceof HttpError
  const status = known ? error.body.statusCode : 500
  useResponse().status = status
  reply({ status, problem: known ? error.message : 'Something went wrong' })
}, TInterceptorPriority.BEFORE_ALL)
```

```ts
// main.ts
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { errorFormat } from './error-format'
import { OrdersController } from './orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.applyGlobalInterceptors(errorFormat)
app.registerControllers(OrdersController)
await app.init()
http.listen(3000)
```

A handler that throws `new HttpError(404, 'No such order')` now answers status 404 with `{"status":404,"problem":"No such order"}`.

::: warning Set the status yourself
`reply()` with a normal value means that the error is solved. Without the line `useResponse().status = status`, the client gets your error text with status 200.
:::

- The status of an `HttpError` is in `error.body.statusCode`. There is no `error.statusCode`.
- For errors that are not an `HttpError`, do not send `error.message` to the client. It can hold details of your database or your files.
- `BEFORE_ALL` matters here: with the default priority the interceptor would miss the refusals of guards ([why](/moost/interceptors#order)).
- To keep the error and change only its text, reply with another `HttpError`. The status then comes from it.

For HTTP there is also an option that changes the body of every error answer, see [Errors](/webapp/errors).

## How several hooks work together

The hooks run one after another, from the inner layer to the outer one: the highest priority value first. They pass one value along: what the handler returned or threw, or what a before hook replied.

1. Each hook receives the value that the hook before it left.
2. If the value is an `Error`, the error hook of the interceptor runs. Otherwise its after hook runs.
3. A hook that throws anything, or replies with an `Error`, turns the value into an error for the hooks that follow.
4. An error hook that replies with a normal value solves the error. The hooks that follow run as after hooks.
5. If the last value is an error, the caller gets the error.

```ts
import { HttpError } from '@moostjs/event-http'
import { defineAfterInterceptor, TInterceptorPriority } from 'moost'

// Runs first. A handler that returns null becomes a 404.
export const nullIsNotFound = defineAfterInterceptor((response, reply) => {
  if (response === null) reply(new HttpError(404, 'Not found'))
}, TInterceptorPriority.AFTER_ALL)
```

`errorFormat` from above formats this 404 too, because it runs later. An after hook that can throw belongs at `AFTER_ALL`: only hooks that come later see its error.

## Log what really happened

An inner hook may have solved an error before your logger sees it. Then the after hook of the logger runs, not its error hook. The third argument, `original`, is what the handler returned or threw, before any hook changed it. So look at it in the after hook:

```ts
// request-logger.ts
import { useRequest } from '@wooksjs/event-http'
import { defineInterceptor, TInterceptorPriority, useLogger } from 'moost'

function log(result: unknown) {
  const { method, url } = useRequest()
  const logger = useLogger('http')
  if (result instanceof Error) logger.error(`${method} ${url} failed: ${result.message}`)
  else logger.info(`${method} ${url} ok`)
}

export const requestLogger = defineInterceptor(
  {
    after: (_response, _reply, original) => log(original),
    error: (error) => log(error),
  },
  TInterceptorPriority.BEFORE_ALL,
)
```

The same goes for an after hook that wraps answers, if it has a lower priority value than your error format: it also wraps the error bodies. Check `original instanceof Error` to leave them alone.

## Hooks in a class

`@Response()` gives the current value, `@Overtake()` the `reply` function:

```ts
import { After, Before, Interceptor, Overtake, Response, TInterceptorPriority } from 'moost'
import type { TOvertakeFn } from 'moost'

@Interceptor(TInterceptorPriority.BEFORE_ALL, 'FOR_EVENT')
export class Timing {
  private start = 0

  @Before()
  begin() {
    this.start = performance.now()
  }

  @After()
  end(@Response() response: unknown, @Overtake() reply: TOvertakeFn) {
    const ms = Math.round(performance.now() - this.start)
    reply({ response, ms })
  }
}
```

The scope `FOR_EVENT` is needed here, because the class keeps the start time of one event. In an `@OnError()` method, `@Response()` gives the error.

Import `Response` from `moost`. Without the import, TypeScript takes the global `Response` of the fetch API, and the build fails.

## Composables

You can get the same values without arguments:

| Composable | Gives | Works in |
|---|---|---|
| `useOvertake()` | the `reply` function | every hook |
| `useInterceptResult()` | the current value | `@After()` and `@OnError()` methods |
| `useInterceptOriginal()` | what the handler returned or threw | `@After()` and `@OnError()` methods |

## Next steps

- [Errors](/webapp/errors): `HttpError`, status codes, error bodies
- [Logging](/moost/logging): where the messages go
- [CLI guards and errors](/cliapp/interceptors): exit codes
