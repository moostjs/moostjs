# Several Instances

Rooms and connections live in the memory of one process. If you run the app more than once, behind a load balancer or as a cluster, a client reaches only one of the processes. A broadcast then misses everybody who is connected to another one.

Give `MoostWs` a **transport**, and room broadcasts reach all processes. A transport passes messages between them, here with Redis:

```ts
// src/chat/redis-transport.ts
import { randomUUID } from 'node:crypto'
import type { WsBroadcastTransport } from '@moostjs/event-ws'
import { createClient } from 'redis'

export class RedisTransport implements WsBroadcastTransport {
  private id = randomUUID() // names this process
  private pub = createClient({ url: process.env.REDIS_URL })
  private sub = this.pub.duplicate() // a client that listens cannot publish

  async connect() {
    await Promise.all([this.pub.connect(), this.sub.connect()])
    return this
  }

  async publish(channel: string, payload: string) {
    await this.pub.publish(channel, `${this.id} ${payload}`)
  }

  async subscribe(channel: string, handler: (payload: string) => void) {
    await this.sub.subscribe(channel, (message) => {
      const end = message.indexOf(' ')
      if (message.slice(0, end) !== this.id) handler(message.slice(end + 1)) // not our own
    })
  }

  async unsubscribe(channel: string) {
    await this.sub.unsubscribe(channel)
  }
}
```

```ts
// src/main.ts
const broadcastTransport = await new RedisTransport().connect()
app.adapter(new MoostWs({ httpApp: http, wooksWs: { broadcastTransport } }))
```

The handlers do not change.

::: warning Skip your own messages
The members in the same process already have the message. Redis also sends it back to the process that has published it. Without the check of `this.id`, everybody there would see it twice.
:::

## What crosses the processes

Only `broadcast()` of [`useWsRooms()`](./rooms#rooms) does. Everything in [`useWsServer()`](./rooms#send-to-everybody) is about the own process:

| Call | Reaches |
|---|---|
| `useWsRooms().broadcast()` | the room in all processes |
| `useWsServer().broadcast()` | the clients of this process |
| `connections()`, `roomConnections()`, `getConnection()` | the clients of this process |

So to reach everybody, let every client join one common room, for example `/chat`, and broadcast to that room. From an HTTP route, publish to your own Redis channel and let each process send to its clients.

## Good to know

- The channel of a room is `ws:room:<room>`. A process listens to it while it has a client in the room.
- If the transport fails, the error is logged. The clients of the own process still get the message, and it is not sent again.
- Messages are not stored. A client that is not connected misses them.
- The load balancer must pass on upgrades. It does not have to send a client to the same process each time: a connection stays where it is.

## Next

- [Rooms and broadcasts](./rooms): the calls in detail.
- [HTTP integration](./integration#stop-the-server): what clients see at a restart.
