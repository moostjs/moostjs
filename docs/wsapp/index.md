# WebSocket

A WebSocket keeps one connection open between a client and your server, so both sides can send at any time. Use it for a chat, live updates or a game.

Moost gives every message a name and a path, like the method and the address of an HTTP request. You write a handler for each:

```ts
import { Message, MessageData, useWsRooms } from '@moostjs/event-ws'
import { Controller, Param } from 'moost'

@Controller('chat')
export class ChatController {
  @Message('join', ':room')
  join(@Param('room') room: string) {
    useWsRooms().join()
    return { room } // the reply to this client
  }

  @Message('say', ':room')
  say(@MessageData() data: { text: string }) {
    useWsRooms().broadcast('said', { text: data.text }) // to the others in the room
  }
}
```

A client sends `join` to `/chat/general`, then `say` to `/chat/general`. Dependency injection, pipes and interceptors work as in the rest of Moost.

## Two ways to run it

- **Together with HTTP** (recommended). One port for both. You decide which address takes WebSockets, and you can check the login and the page a connection comes from. See [HTTP integration](./integration).
- **Alone**, with `WsApp`. A server that only speaks WebSocket. It accepts a connection on every path, and handlers cannot read the request, so it cannot check a cookie. Use it inside a private network, for a tool or for a test:

```ts
import { WsApp } from '@moostjs/event-ws'

new WsApp().controllers(ChatController).start(3000)
```

If only the server has something to tell, [server-sent events](/webapp/response#streams-and-server-sent-events) over HTTP are simpler.

## Install

```bash
npm install @moostjs/event-ws @moostjs/event-http
```

Or start with a project that has both: `npm create moost@latest chat -- --http --ws`.

## Pages

- [Quick Start](./quick-start): a chat in the terminal, from an empty folder.
- [Handlers](./handlers): messages, connect and disconnect.
- [Routing](./routing): events, paths and parameters.
- [Message data](./request): what a handler can read.
- [Rooms and broadcasts](./rooms): send to a group, to everybody, or to one client.
- [Errors](./errors): refuse a message or a connection.
- [HTTP integration](./integration): one server for HTTP and WebSocket.
- [Authentication](./auth): who may connect, and from which page.
- [Client](./client): connect from a browser or from Node.js.
- [Several instances](./instances): rooms across more than one process.
- [Testing](./testing): test a controller with a real client.
- [API](./api): every export, option and close code.
