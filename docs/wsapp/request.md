# Message Data

A handler reads what it needs through its parameters:

```ts
import { ConnectionId, Message, MessageData } from '@moostjs/event-ws'
import { Controller, Param } from 'moost'

@Controller('chat')
export class ChatController {
  @Message('say', ':room')
  say(
    @Param('room') room: string,
    @MessageData() data: { text: string },
    @ConnectionId() id: string,
  ) {
    console.log(`${id} says in ${room}: ${data.text}`)
  }
}
```

For the message `{ "event": "say", "path": "/chat/general", "data": { "text": "Hello" } }`, `room` is `general` and `data` is `{ text: 'Hello' }`.

## All decorators

| Decorator | Value | Where |
|---|---|---|
| `@MessageData()` | The `data` of the message, already parsed. | `@Message` |
| `@Param(name)`, `@Params()` | [Parameters](./routing#parameters) of the path. From `moost`. | `@Message` |
| `@MessagePath()` | The path as the client has sent it: `/chat/general`. | `@Message` |
| `@MessageType()` | The event: `say`. | `@Message` |
| `@MessageId()` | The number of the call, a `string` or `number`. `undefined` if the client does not wait for a reply. | `@Message` |
| `@RawMessage()` | The message before parsing, a `Buffer` or `string`. | `@Message` |
| `@ConnectionId()` | The id of the connection, a UUID. | everywhere |

A type such as `{ text: string }` is a promise to TypeScript only. The client can send anything, also no `data` at all. Check it by hand, or for all handlers with a [validation pipe](/validation/).

A name that the client puts into `data` proves nothing: anybody can write `"from": "Ann"`. Take the user from the login. See [Authentication](./auth).

## The request behind the connection

With [HTTP integration](./integration), every handler can also read the request that opened the connection, with the functions of HTTP:

```ts
import { useCookies, useHeaders, useRequest } from '@wooksjs/event-http'

@Connect()
onConnect() {
  const { url } = useRequest() // /chat
  const { origin } = useHeaders() // the page that has opened the connection
  const session = useCookies().getCookie('sid')
}
```

This works in `@Message` and `@Disconnect` too. It is always the request from the beginning: a cookie that has changed since then is not seen. The request can only be read. There is no response to write to.

With `WsApp` there is no such request, and these functions fail with `Key "http.req" is not set`.

## In a service

Services and interceptors have no such parameters. They use functions, for example `useWsMessage()` and `useWsConnection()`:

```ts
import { useWsConnection, useWsMessage } from '@moostjs/event-ws'

const { data, path, event, id, raw } = useWsMessage<{ text: string }>()
const { id: connectionId, send, close } = useWsConnection()
```

See the [API](./api#functions).

## Next

- [Rooms and broadcasts](./rooms): send to other clients.
- [Your own decorators](/moost/custom-decorators): for example `@CurrentUser()`.
