# Handlers


Moost WS provides three decorator types for handling WebSocket events: message handlers, connection handlers, and disconnection handlers.

[[toc]]

## Message Handlers

The `@Message` decorator registers a handler for routed WebSocket messages. Each message from the client carries an `event` type and a `path` — the decorator matches on both.

```ts
import { Message, MessageData } from '@moostjs/event-ws'
import { Controller } from 'moost'

@Controller()
export class EchoController {
  @Message('echo', '/echo')
  echo(@MessageData() data: unknown) {
    return data
  }
}
```

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `event` | `string` | The message event type to match (e.g. `"message"`, `"join"`, `"rpc"`) |
| `path` | `string` (optional) | Route path with optional parameters (e.g. `"/chat/:room"`) |

When `path` is omitted, the handler method name is used as the path.

### Return Values

The return value of a message handler is sent back to the client as a reply — but **only** when the client sent a correlation ID (i.e. used `call()` instead of `send()`).

```ts
@Message('query', '/status')
getStatus() {
  return { online: true, uptime: process.uptime() }
}
```

If the client sends `{ event: "query", path: "/status", id: 1 }`, they receive:
```json
{ "id": 1, "data": { "online": true, "uptime": 42.5 } }
```

If the client sends without an `id` (fire-and-forget), the return value is ignored.

### Multiple Events on the Same Path

You can register multiple event types on the same path:

```ts
@Controller('chat')
export class ChatController {
  @Message('join', ':room')
  join(@Param('room') room: string) { /* ... */ }

  @Message('leave', ':room')
  leave(@Param('room') room: string) { /* ... */ }

  @Message('message', ':room')
  message(@Param('room') room: string) { /* ... */ }
}
```

## Connection Handler

The `@Connect` decorator runs when a new WebSocket connection is established. It executes inside the connection context, where you can access the connection ID.

```ts
import { Connect, ConnectionId } from '@moostjs/event-ws'
import { Controller } from 'moost'

@Controller()
export class LifecycleController {
  @Connect()
  onConnect(@ConnectionId() id: string) {
    console.log(`New connection ${id}`)
  }
}
```

In [HTTP-integrated mode](./integration) the connection context has the HTTP upgrade context as its parent, so you can also read the upgrade request via HTTP composables:

```ts
import { useHeaders } from '@wooksjs/event-http'

@Connect()
onConnect(@ConnectionId() id: string) {
  const headers = useHeaders() // HTTP-integrated mode only
  console.log(`New connection ${id} from ${headers['user-agent']}`)
}
```

In standalone mode there is no HTTP upgrade context, so HTTP composables like `useHeaders()` throw — see [HTTP Context in WebSocket Handlers](./request#http-context-in-websocket-handlers).

::: warning
If the `@Connect` handler throws an error or returns a rejected promise, or a guard on it replies with an `Error`, the connection is refused and closed immediately.
:::

The handler may be async. Messages the client sends before it settles are held and handled in order once the connection is accepted; the messages of a refused connection are discarded. More than 1000 held messages, or more than 1 MB of them (`maxMessageSize` when larger), close the connection with code `1008`.

::: warning One handler per application
Only one `@Connect` and one `@Disconnect` handler can be active per application — registering a second one (e.g. in another controller) silently replaces the first. Centralize connection lifecycle logic in a single controller.
:::

## Disconnection Handler

The `@Disconnect` decorator runs when a WebSocket connection closes. Use it for cleanup tasks like removing user state or notifying other clients. It runs once for each connection `@Connect` accepted, and never for a refused one.

```ts
import { Disconnect, ConnectionId } from '@moostjs/event-ws'
import { Controller } from 'moost'

@Controller()
export class LifecycleController {
  @Disconnect()
  onDisconnect(@ConnectionId() id: string) {
    console.log(`Connection ${id} closed`)
    // clean up user state, notify others, etc.
  }
}
```

::: tip
Room membership is automatically cleaned up when a connection closes — you don't need to manually leave rooms in the disconnect handler.
:::

## Handler Context

All three handler types participate in the full Moost event lifecycle:

1. **Scope registration** — `FOR_EVENT` scoped instances are created (each `@Message` has its own scope; `@Connect`/`@Disconnect` share the connection's)
2. **Interceptor before** — Runs before args are resolved; can short-circuit the handler
3. **Argument resolution** — Pipes resolve, transform, and validate parameters
4. **Handler execution** — Your method body runs
5. **Interceptor after/error** — Post-processing or error handling
6. **Scope cleanup** — Event-scoped instances are released

This means you can use all standard Moost features with WebSocket handlers:

```ts
import { Message, MessageData } from '@moostjs/event-ws'
import { Controller, Intercept } from 'moost'
import { AuthGuard } from './auth.guard'
import type { AnnounceDto } from './dto'

@Controller('admin')
@Intercept(AuthGuard)
export class AdminController {
  @Message('broadcast', '/announce')
  announce(@MessageData() data: AnnounceDto) {
    // protected by AuthGuard; data goes through the pipes pipeline
  }
}
```

Validation runs through the same pipeline — e.g. register `validatorPipe()` from `@atscript/moost-validator` as a global pipe. See [Validation](/moost/pipes/validate).

## One Controller, Multiple Handler Types

A single controller can contain all three handler types alongside regular HTTP handlers (if you're using both adapters):

```ts
@Controller('chat')
export class ChatController {
  @Connect()
  onConnect(@ConnectionId() id: string) { /* ... */ }

  @Disconnect()
  onDisconnect(@ConnectionId() id: string) { /* ... */ }

  @Message('join', ':room')
  join(@Param('room') room: string) { /* ... */ }

  @Message('message', ':room')
  message(@Param('room') room: string) { /* ... */ }
}
```
