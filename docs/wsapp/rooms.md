# Rooms and Broadcasts

A room is a group of connections. A handler lets its client join, and sends to all others in the room with one call.

```ts
import { Message, MessageData, useWsRooms, WsError } from '@moostjs/event-ws'
import { Controller, Param } from 'moost'

@Controller('chat')
export class ChatController {
  @Message('join', ':room')
  join() {
    const { join, broadcast } = useWsRooms()
    join()
    broadcast('joined')
  }

  @Message('say', ':room')
  say(@Param('room') room: string, @MessageData() data: { text: string }) {
    const { rooms, broadcast } = useWsRooms()
    if (!rooms().includes(`/chat/${room}`)) throw new WsError(403, 'Join the room first')
    broadcast('said', { text: data.text })
  }

  @Message('leave', ':room')
  leave() {
    useWsRooms().leave()
  }
}
```

The name of a room is a string. By default it is the path of the message, so `join`, `say` and `leave` for `/chat/general` all mean the room `/chat/general`.

The other clients receive:

```json
{ "event": "said", "path": "/chat/general", "params": { "room": "general" }, "data": { "text": "Hello" } }
```

::: warning A room protects nothing by itself
A client can join every room for which your `join` handler lets it, and `broadcast()` also sends to a room that the sender has not joined. For a private room, check in `join` whether the user may enter, and in `say` whether the client is in the room, as above.
:::

## Rooms

| Call | What it does |
|---|---|
| `join(room?)` | Join a room. |
| `leave(room?)` | Leave it. |
| `rooms()` | The names of the rooms this connection is in. |
| `broadcast(event, data?, options?)` | Send to the room, but not to the sender. |

Without a name, the path of the message is the room. A connection can be in many rooms. When it ends, it leaves all of them by itself.

Options of `broadcast()`:

```ts
broadcast('said', data, {
  room: '/chat/lobby', // another room
  excludeSelf: false, // the sender gets it too
})
```

## Send to one client

To the client that has sent the message:

```ts
import { useWsConnection } from '@moostjs/event-ws'

useWsConnection().send('hint', '/chat/general', { text: 'Only for you' })
```

To another client, by the id of its connection:

```ts
import { useWsServer } from '@moostjs/event-ws'

useWsServer().getConnection(id)?.send('hint', '/chat/general', { text: 'Only for you' })
```

A person can have several connections, one for each tab. To reach a person, let each connection join a room of its user with its first message, for example `join('user:' + userId)`, and send to that room. Choose this name on the server, never from what the client sends.

A message to a connection that is just closing is dropped.

## Send to everybody

`useWsServer()` works in every handler, and also outside of WebSocket: in an HTTP route, a service or a job. This route tells all clients something:

```ts
import { Post } from '@moostjs/event-http'
import { useWsServer } from '@moostjs/event-ws'

@Post('announce')
@Intercept(adminOnly)
announce() {
  useWsServer().broadcast('announcement', '/chat', { text: 'Back in 5 minutes' })
}
```

| Call | What it does |
|---|---|
| `broadcast(event, path, data?)` | Send to all clients. |
| `connections()` | All connections: a `Map` from id to connection. |
| `roomConnections(room)` | The connections in a room: a `Set`. |
| `getConnection(id)` | One connection, or `undefined`. |

To send to a room from such a place, go through its connections:

```ts
for (const member of useWsServer().roomConnections('/chat/general')) {
  member.send('said', '/chat/general', { text: 'Hello from the server' })
}
```

All of this is about the clients of **this process**. If you run more than one, see [Several instances](./instances).

## Say that somebody has left

In `@Disconnect()` there is no message, so `useWsRooms()` fails there. Read the rooms from the connection. It is still in them at this moment:

```ts
@Disconnect()
onDisconnect(@ConnectionId() id: string) {
  const { getConnection, roomConnections } = useWsServer()
  for (const room of getConnection(id)?.rooms ?? []) {
    for (const member of roomConnections(room)) {
      if (member.id !== id) member.send('left', room, { id })
    }
  }
}
```

## Next

- [Several instances](./instances): one room across processes.
- [Client](./client): receive what the server sends, and join again after a lost connection.
- [Authentication](./auth): who is behind a connection.
