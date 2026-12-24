# WebSocket Quick Start

You build a small chat: a server with one room, and a client for the terminal. It takes about five minutes.

You need Node.js 22.12 or newer.

## 1. Create a project

```bash
npm create moost@latest chat -- --http --ws
cd chat
npm install
npm install @wooksjs/ws-client
```

Press Enter for the questions the command asks. The project has an example of its own in `src/controllers/ws.controller.ts`. You can leave it there.

## 2. Write the server

```ts
// src/controllers/chat.controller.ts
import { Upgrade } from '@moostjs/event-http'
import { Message, MessageData, useWsRooms, WooksWs, WsError } from '@moostjs/event-ws'
import { Controller, Param } from 'moost'

@Controller('chat')
export class ChatController {
  constructor(private ws: WooksWs) {}

  @Upgrade('') // ws://localhost:3000/chat
  connect() {
    return this.ws.upgrade()
  }

  @Message('join', ':room')
  join(@Param('room') room: string) {
    const { join, broadcast } = useWsRooms()
    join() // the room is the path of the message: /chat/<room>
    broadcast('joined', { room })
    return { room }
  }

  @Message('say', ':room')
  say(@MessageData() data: { text: string }) {
    if (!data?.text) throw new WsError(400, 'Write something')
    useWsRooms().broadcast('said', { text: data.text }) // to all others in the room
    return { sent: true }
  }
}
```

- `@Upgrade('')` is the address where clients connect. Every other address refuses them with a 404.
- `@Message('say', ':room')` handles the event `say` on the path `/chat/<room>`.
- What a handler returns is the reply to the client that has sent the message.

Register the class in `src/main.ts`. Add the import, and add the class to the call that is already there:

```ts
import { ChatController } from './controllers/chat.controller'

await app.registerControllers(AppController, WsController, ChatController).init()
```

## 3. Write a client

```js
// chat.mjs
import { createInterface } from 'node:readline'
import { createWsClient } from '@wooksjs/ws-client'

const room = '/chat/general'
const client = createWsClient('ws://localhost:3000/chat')

client.on('joined', room, () => console.log('* somebody joined'))
client.on('said', room, ({ data }) => console.log(`> ${data.text}`))

client.onOpen(async () => {
  console.log('joined', await client.call('join', room))
  createInterface({ input: process.stdin }).on('line', (text) => {
    client.call('say', room, { text }).catch((error) => console.log(error.code, error.message))
  })
})
```

`call()` sends a message and waits for the reply. `on()` listens for what the server sends by itself.

## 4. Try it

Start the server with `npm run dev`. If it shows another port than 3000, change it in `chat.mjs`. Then run `node chat.mjs` in two more terminals and write in one of them:

```
$ node chat.mjs                 $ node chat.mjs
joined { room: 'general' }
* somebody joined               joined { room: 'general' }
> Hello                         Hello
```

Send an empty line, and the error of the handler comes back: `400 Write something`.

::: warning Anybody can connect
This chat has no login yet. Before you put a WebSocket on the internet, read [Authentication](./auth).
:::

## Next steps

- [Handlers](./handlers): react when a client connects or leaves.
- [Rooms and broadcasts](./rooms): more ways to send.
- [Authentication](./auth): a login and a check of the page.
- [Client](./client): the same client in a browser, with reconnecting.
