# Errors

Throw a `WsError` with a number and a text, and the client gets both:

```ts
import { Message, MessageData, WsError } from '@moostjs/event-ws'
import { Controller } from 'moost'

@Controller('chat')
export class ChatController {
  @Message('say', ':room')
  say(@MessageData() data: { text: string }) {
    if (!data?.text) throw new WsError(400, 'Write something')
  }
}
```

```json
{ "id": 1, "error": { "code": 400, "message": "Write something" } }
```

The number is yours to choose. Most apps use those of HTTP: 400, 401, 403, 404, 409, 429.

## What the client sees

| What happens | Reply |
|---|---|
| The handler throws or returns a `WsError` | its code and message |
| The handler throws or returns any other error | `500 Internal Error` |
| No handler fits | `404 Not found` |

The text of an unexpected error is not sent. It is logged on the server.

::: warning Only a call gets an error
A message sent with `send()` does not wait for a reply, so its error goes nowhere: a `WsError` is dropped without a log entry, any other error is only logged. If the client has to know, let it use `call()`.
:::

On the client, `call()` rejects with a `WsClientError`:

```ts
import { WsClientError } from '@wooksjs/ws-client'

try {
  await client.call('say', '/chat/general', {})
} catch (error) {
  if (error instanceof WsClientError && error.code === 400) showHint(error.message)
}
```

## In a guard

A [guard](/moost/interceptors) can throw or reply with the error. Both refuse:

```ts
import { WsError } from '@moostjs/event-ws'
import { defineBeforeInterceptor, TInterceptorPriority } from 'moost'

export const signedInOnly = defineBeforeInterceptor((reply) => {
  if (!isSignedIn()) reply(new WsError(401, 'Sign in first'))
}, TInterceptorPriority.GUARD)
```

Use a `WsError`. A guard that throws an `HttpError` refuses too, but the client only sees `500 Internal Error`, because the code and the text of other errors are not sent.

## Refuse a connection

There are two moments to refuse, and the client learns more at the second one:

| Refused in | What the client sees |
|---|---|
| the `@Upgrade` route | The connection fails. A browser reports `1006`, without a text. Other clients get the HTTP status of your error. |
| `@Connect()` | The connection opens and closes at once, with a code and your text. |

```ts
@Connect()
onConnect() {
  if (useWsServer().connections().size >= 1000) throw new WsError(503, 'Server is full')
}
```

The close code is `1008` for a `WsError` with 401 or 403, and `1011` for every other error. The reason is the message of the error, cut after 123 bytes. For any other error the reason is `Internal Error`, and its own text is only in the log.

Refuse a missing login in the upgrade route: then no connection exists at all. Use `@Connect()` when the client has to know why.

## Log or change errors

An error interceptor sees the errors of all handlers of a controller, or of the whole app:

```ts
import { WsError } from '@moostjs/event-ws'
import { defineErrorInterceptor, Intercept, TInterceptorPriority } from 'moost'

const translateErrors = defineErrorInterceptor((error, reply) => {
  if (error instanceof NameTakenError) reply(new WsError(409, 'This name is taken'))
}, TInterceptorPriority.CATCH_ERROR)

@Controller('chat')
@Intercept(translateErrors)
export class ChatController {}
```

If it does not reply, the error goes on as before. With `reply(value)` the client gets a normal reply with this value.

## Next

- [Close codes](./api#close-codes): all codes the server uses.
- [Authentication](./auth): the guard for the upgrade route.
- [Interceptors](/moost/interceptors): order and priorities.
