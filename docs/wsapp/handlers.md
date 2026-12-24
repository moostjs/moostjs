# Handlers

A WebSocket controller can react to three things: a message, a new connection, and the end of a connection.

```ts
import { Connect, ConnectionId, Disconnect, Message, MessageData } from '@moostjs/event-ws'
import { Controller } from 'moost'

@Controller('chat')
export class ChatController {
  @Connect()
  onConnect(@ConnectionId() id: string) {
    console.log(`${id} is here`)
  }

  @Message('say', 'general')
  say(@MessageData() data: { text: string }) {
    return { length: data.text.length }
  }

  @Disconnect()
  onDisconnect(@ConnectionId() id: string) {
    console.log(`${id} has left`)
  }
}
```

A controller can have HTTP routes as well.

## Messages

`@Message(event, path)` handles the messages with this event and this path. See [Routing](./routing).

What the handler returns, or the promise it returns, is the reply. The client gets it only if it has asked for one: with `call()` of the [client](./client), not with `send()`. A handler that returns nothing replies `null`.

Messages of one client are handled at the same time. If a handler is `async`, the next message does not wait for it.

## New connections

`@Connect()` runs once for each new connection, before its first message is handled.

If it throws, or a [guard](/moost/interceptors) on it refuses, the connection is closed. See [Errors](./errors#refuse-a-connection).

It may be `async`. Messages that arrive in the meantime wait and are then handled in their order. More than 1,000 waiting messages, or more than 1 MB of them, close the connection with code `1008`. (The 1 MB grows with a larger `maxMessageSize`.)

## Ended connections

`@Disconnect()` runs when a connection ends, for each one that `@Connect()` has accepted. It does not run for a refused connection.

The connection leaves its rooms by itself. To tell the others in the room, see [Say that somebody has left](./rooms#say-that-somebody-has-left).

::: warning One of each per app
An app can have only one `@Connect()` and one `@Disconnect()` handler. A second one replaces the first without a warning. Keep both in one controller.
:::

## Interceptors, pipes and injection

All three kinds of handlers run through the same [steps](/moost/event-lifecycle) as every Moost handler. So this works as it does for HTTP:

```ts
import { Message, MessageData } from '@moostjs/event-ws'
import { Controller, Intercept } from 'moost'
import { adminOnly } from './guards'
import { AnnounceDto } from './announce.dto'

@Controller('admin')
@Intercept(adminOnly)
export class AdminController {
  @Message('announce', 'all')
  announce(@MessageData() data: AnnounceDto) {
    // `adminOnly` has let it pass, and `data` went through the pipes
  }
}
```

- **Validation**: the data of a message comes from the client, so check it. A [validation pipe](/validation/) does it for all handlers.
- **Guards**: a guard protects a message, a connection or an upgrade route. See [Errors](./errors#in-a-guard).
- **Scopes**: a class with `@Injectable('FOR_EVENT')` is created anew for each message. `@Connect()` and `@Disconnect()` share one scope, that of the connection.

## Next

- [Message data](./request): everything a handler can read.
- [Rooms and broadcasts](./rooms): send to others.
- [Errors](./errors): what the client sees when a handler throws.
