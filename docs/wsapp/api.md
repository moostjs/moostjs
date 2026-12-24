# WebSocket API

Everything that `@moostjs/event-ws` exports.

## Decorators for handlers

| Decorator | Runs |
|---|---|
| `@Message(event, path?)` | for each message with this event and path. `path` defaults to the name of the method. See [Routing](./routing). |
| `@Connect()` | for each new connection. One per app. |
| `@Disconnect()` | when an accepted connection ends. One per app. |

`@Upgrade(path?)`, the route that accepts connections, comes from `@moostjs/event-http`.

## Decorators for parameters

`@MessageData()`, `@MessagePath()`, `@MessageType()`, `@MessageId()`, `@RawMessage()`, `@ConnectionId()`. See the [table](./request#all-decorators).

## `MoostWs`

The adapter.

```ts
import { MoostWs } from '@moostjs/event-ws'

app.adapter(new MoostWs({ httpApp: http, wooksWs: { maxMessageSize: 64 * 1024 } }))
```

| Field | Meaning |
|---|---|
| `httpApp` | The `MoostHttp` (or a `WooksHttp`) whose server to use. Without it, the adapter has a server of its own. |
| `wooksWs` | The options below, or a `WooksWs` that you have made. |

| Method | What it does |
|---|---|
| `listen(port, hostname?)` | Start the own server. Not with `httpApp`. |
| `close()` | Close all connections with code `1001`. `app.dispose()` calls it. |
| `getWsApp()` | The `WooksWs` behind the adapter. |

Both can be injected: `MoostWs` and `WooksWs`, by class or by the names `'MoostWs'` and `'WooksWs'`. `WooksWs` has `upgrade()`, which accepts a connection in an `@Upgrade` route.

### Options

| Option | Default | Meaning |
|---|---|---|
| `maxMessageSize` | 1 MB (1,048,576) | The largest message from a client, in bytes. A larger one closes the connection. |
| `heartbeatInterval` | `30000` | Milliseconds between two pings. A client that has not answered by the next one is disconnected. `0` turns it off. Only without `httpApp`. |
| `broadcastTransport` | | Sends room broadcasts to [other processes](./instances). |
| `messageParser` | JSON | `(raw) => message`: read another format. |
| `messageSerializer` | JSON | `(message) => string \| Buffer`: write another format. The client needs the same. |
| `wsServerAdapter` | the `ws` package | Another WebSocket server: an object with `create({ maxPayload })`. |
| `logger` | the logger of Wooks | A logger for the adapter. |

A broadcast is serialized once for all clients.

## `WsApp`

A Moost app with only a WebSocket server. It accepts connections on every path.

```ts
import { WsApp } from '@moostjs/event-ws'

const app = new WsApp()
  .controllers(ChatController)
  .useWsOptions({ ws: { maxMessageSize: 64 * 1024 } })
await app.start(3000)
```

| Method | What it does |
|---|---|
| `controllers(…)` | The same as `registerControllers()`. |
| `useWsOptions({ ws })` | Set the [options](#options). Before `start()`. |
| `start(port, hostname?)` | Initialize the app and listen. |
| `getWsAdapter()` | The `MoostWs`, after `start()`. |

## Functions

| Function | Where | Returns |
|---|---|---|
| `useWsMessage<T>()` | `@Message` | `{ data, path, event, id, raw }` |
| `useWsConnection()` | every handler | `{ id, send(event, path, data?, params?), close(code?, reason?) }` |
| `useWsRooms()` | `@Message` | `{ join, leave, rooms, broadcast }`, see [Rooms](./rooms#rooms) |
| `useWsServer()` | everywhere | `{ broadcast, connections, roomConnections, getConnection }`, see [Send to everybody](./rooms#send-to-everybody) |
| `currentConnection()` | every handler | The event context of the connection, to keep [values of your own](https://wooks.moost.org/wsapp/composables.html#currentconnection) for its lifetime. |

A connection from `useWsServer()` is a `WsConnection` with `id`, `rooms`, `send(event, path, data?, params?)` and `close(code?, reason?)`.

## `WsError`

`new WsError(code, message)`. See [Errors](./errors).

## Messages on the wire

Each message is a JSON text. You need this only for a client that does not use `@wooksjs/ws-client`.

| Direction | Message |
|---|---|
| Client to server | `{ "event", "path", "data"?, "id"? }` |
| Reply | `{ "id", "data" }` or `{ "id", "error": { "code", "message" } }` |
| Sent by the server | `{ "event", "path", "params"?, "data"? }` |

A message with an `id` gets exactly one reply with the same `id`. A message that is not valid JSON, or has no `event` or `path`, is dropped without a reply. More in [Wire Protocol](https://wooks.moost.org/wsapp/protocol.html).

## Close codes

| Code | Reason |
|---|---|
| `1001` | The server stops, or the client did not answer a ping. |
| `1008` | `@Connect` threw a `WsError` with 401 or 403, or the client sent too much before it was accepted. |
| `1009` | A message was larger than `maxMessageSize`. |
| `1011` | `@Connect` threw another error. |
| `1006` | Set by the client itself: the upgrade was refused, or the connection broke. |

## For tests and tools

- `prepareTestWsMessageContext()`, `prepareTestWsConnectionContext()`: see [Testing](./testing#test-a-function-without-a-server). Types: `TTestWsMessageContext`, `TTestWsConnectionContext`.
- `wsMessageKind`, `wsConnectionKind`: the event kinds, for code that must know in which kind of event it runs.
- `WsRoomManager`: the class that keeps the rooms.
- Types: `TWooksWsOptions`, `WsConnection`, `WsBroadcastTransport`, `WsBroadcastOptions`, `WsClientMessage`, `WsReplyMessage`, `WsPushMessage`, `WsServerAdapter`, `WsSocket`.

From `moost`, for convenience: `Controller`, `Intercept`, `Description`, `Param`, `defineInterceptor`, `defineBeforeInterceptor`, `defineAfterInterceptor`, and the type of `TInterceptorPriority`. To use `TInterceptorPriority.GUARD` in code, import it from `moost`.
