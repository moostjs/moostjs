# Authentication

Check two things before you accept a WebSocket from a browser:

1. **Who is it?** A browser cannot add a header such as `Authorization` to a WebSocket. It does send its cookies, so use the session cookie of your [login](/webapp/auth).
2. **From which page does it come?** Any page on the internet may open a WebSocket to your server, and the browser may send your user's cookie with it. The header `Origin` names the page. Accept only your own.

Both belong into a guard on the `@Upgrade` route. This needs the [HTTP integration](./integration).

## Cookie and origin

```ts
// src/chat/chat.guard.ts
import { WsError } from '@moostjs/event-ws'
import { useCookies, useHeaders } from '@wooksjs/event-http'
import { defineBeforeInterceptor, TInterceptorPriority } from 'moost'
import { findSession } from '../sessions' // your own: gives the user of a session id

const pages = ['https://chat.example'] // while developing also http://localhost:3000

export async function currentUser() {
  const user = await findSession(useCookies().getCookie('sid'))
  if (!user) throw new WsError(401, 'Sign in first')
  return user
}

export const chatGuard = defineBeforeInterceptor(async () => {
  const { origin } = useHeaders()
  if (!origin || !pages.includes(origin)) throw new WsError(403, 'Unknown origin')
  await currentUser()
}, TInterceptorPriority.GUARD)
```

```ts
// src/chat/chat.controller.ts
import { Upgrade } from '@moostjs/event-http'
import { Message, MessageData, useWsRooms, WooksWs } from '@moostjs/event-ws'
import { Controller, Intercept } from 'moost'
import { chatGuard, currentUser } from './chat.guard'

@Controller('chat')
export class ChatController {
  constructor(private ws: WooksWs) {}

  @Upgrade('')
  @Intercept(chatGuard) // [!code focus]
  connect() {
    return this.ws.upgrade()
  }

  @Message('say', ':room')
  async say(@MessageData() data: { text: string }) {
    const { broadcast } = useWsRooms()
    const { name } = await currentUser() // from the session, not from the message // [!code focus]
    broadcast('said', { name, text: data.text })
  }
}
```

The page needs no extra code. The browser sends the cookie by itself:

```ts
const client = createWsClient('wss://chat.example/chat')
```

This is what different clients get:

| Client | Result |
|---|---|
| Page `https://chat.example`, signed in | connected |
| The same page without the cookie | refused with a 401 |
| Page `https://evil.example`, with the cookie | refused with a 403 |
| No `Origin` header | refused with a 403 |
| Another path, such as `/other` | refused with a 404 |

The code of a web page cannot read this status: it sees only the close code `1006`, without a reason. Other clients, and a proxy in front of your app, get the status. The text of the error is in the [log of the HTTP adapter](/moost/logging), at the level `debug`, which is off by default.

::: warning Keep both checks
Set the cookie with `HttpOnly`, `Secure` and `SameSite=Lax`, but do not leave out the check of the origin: for `SameSite`, a page on `other.chat.example` counts as your own site.
:::

`Origin` protects the users of a browser. A program can send any `Origin` it likes, so it never replaces the login.

## When the login ends

The guard runs once, when the connection starts. After that the connection stays open, also if the user signs out or is blocked. `currentUser()` in the handler looks up the session for each message, so nobody can send any more. But the client still **receives**. Close its connections when the session ends:

```ts
import { useCookies } from '@wooksjs/event-http'

@Post('logout')
async logout() {
  const sid = useCookies().getCookie('sid')
  await endSession(sid)
  for (const connection of useWsServer().roomConnections(`session:${sid}`)) {
    connection.close(1008, 'Signed out')
  }
}
```

For this, let each connection join a room named after its session, for example when it joins its first chat room:

```ts
@Message('join', ':room')
join() {
  const { join } = useWsRooms()
  join()
  join(`session:${useCookies().getCookie('sid')}`) // [!code focus]
}
```

Only the connections of this process are found. With [several instances](./instances), tell the others too.

## Without a cookie: a ticket

If the page and the server are on different domains, the browser does not send your cookie. Then let the page ask for a ticket first, with its usual login, and put the ticket into the address:

```ts
import { randomUUID } from 'node:crypto'
import { Post, Query, Upgrade } from '@moostjs/event-http'

private tickets = new Map<string, { userId: string; expires: number }>() // or Redis

@Post('ticket')
@Intercept(signedInOnly)
ticket() {
  const ticket = randomUUID()
  this.tickets.set(ticket, { userId: currentUserId(), expires: Date.now() + 30_000 })
  return { ticket }
}

@Upgrade('')
connect(@Query('ticket') ticket: string) {
  const entry = this.tickets.get(ticket)
  this.tickets.delete(ticket) // it works once
  if (!entry || entry.expires < Date.now()) throw new WsError(401, 'Ask for a new ticket')
  return this.ws.upgrade()
}
```

```ts
const client = createWsClient(`wss://api.example/chat?ticket=${ticket}`)
```

`signedInOnly` and `currentUserId()` stand for the guard and the user of your own [login](/webapp/auth).

Addresses end up in logs. So never put a session id or a long-lived token there, only a ticket that works once and for a few seconds. For the same reason a client with `reconnect` cannot use it again: make a new client with a new ticket.

## Clients that are not browsers

A program can send a header. Give it its own route, with a guard that reads the `Authorization` header as for any HTTP route. See [Authentication over HTTP](/webapp/auth).

## Next

- [Errors](./errors#refuse-a-connection): what a refused client sees.
- [Rooms and broadcasts](./rooms): who may join a room.
- [Client](./client): the page's side.
- [WebSockets with Aooth](https://aooth.moost.org/moost/auth-guard#websocket), if it does your login.
