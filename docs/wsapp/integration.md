# HTTP Integration

HTTP and WebSocket can share one server and one port. You choose the address that takes WebSockets, and you see the request with its cookies and headers before you accept.

## Set it up

```ts
import { Moost } from 'moost'
import { MoostHttp } from '@moostjs/event-http'
import { MoostWs } from '@moostjs/event-ws'
import { ChatController } from './controllers/chat.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.adapter(new MoostWs({ httpApp: http })) // [!code focus]

app.registerControllers(ChatController)
await app.init()
await http.listen(3000)
```

Create `MoostWs` before `http.listen()`. A server that already listens does not take WebSockets.

## The address for WebSockets

A connection starts as an HTTP request that asks for an upgrade. `@Upgrade()` is the route for it:

```ts
import { Upgrade } from '@moostjs/event-http'
import { WooksWs } from '@moostjs/event-ws'
import { Controller } from 'moost'

@Controller('chat')
export class ChatController {
  constructor(private ws: WooksWs) {}

  @Upgrade('') // ws://localhost:3000/chat
  connect() {
    return this.ws.upgrade() // accept
  }
}
```

Import `WooksWs` as a value, not with `import type`: Moost needs the class to inject it. If your build does not write the types of parameters into the code, use its name: `@Inject('WooksWs') private ws: WooksWs`, with `Inject` from `moost`.

Once the app has one `@Upgrade` route, every other address refuses a WebSocket with a 404. **Without any such route, every address accepts one**, so always write one.

There can be several, for example one with stricter checks:

```ts
@Upgrade('admin')
@Intercept(adminOnly)
connectAdmin() {
  return this.ws.upgrade()
}
```

All of them lead to the same handlers. A client that came in at `/chat` can send every message, also `announce` to `/admin/all`. So put a guard on the handlers too, not only on the route.

## Before you accept

The route is an HTTP handler: guards, `@Query()`, cookies and headers work as usual. If it throws, the connection fails. Check there who the client is and from which page it comes. See [Authentication](./auth), with a complete guard.

## The request in later handlers

`@Connect`, `@Message` and `@Disconnect` can read the request that opened the connection. See [Message data](./request#the-request-behind-the-connection).

## Dead connections

If a client loses its network, the server may not notice for a long time. With `WsApp` the server sends a ping every 30 seconds and closes a connection that does not answer. With HTTP integration there is **no ping**. If you need it, let the clients send a small message at intervals, and close connections that were silent for too long.

A proxy in front of the server often closes a silent connection after a minute. A message at intervals prevents that too. The proxy must also pass on upgrades: see [Production](/webapp/production).

## Stop the server

`app.dispose()` closes all connections with the code `1001`, and a client with `reconnect` connects again to the new process. Clients that do not answer within 2 seconds are cut off. See [Shutdown](/moost/app-dispose).

## Next

- [Authentication](./auth): do this before you go live.
- [Rooms and broadcasts](./rooms#send-to-everybody): send to clients from an HTTP route.
- [Options](./api#options): message size, transport and more.
