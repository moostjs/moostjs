# Client

`@wooksjs/ws-client` connects to your server from a browser or from Node.js. It waits for replies, listens for messages and can connect again after a loss.

```bash
npm install @wooksjs/ws-client
```

This page talks to the chat of the [Quick Start](./quick-start):

```ts
import { createWsClient } from '@wooksjs/ws-client'

const room = '/chat/general'
const client = createWsClient('ws://localhost:3000/chat', { reconnect: true })

client.on<{ text: string }>('said', room, ({ data }) => {
  console.log(data.text)
})

client.onOpen(async () => {
  await client.call('join', room) // also after a reconnect
})

export function say(text: string) {
  return client.call('say', room, { text })
}
```

Two addresses are in play: the URL is the [upgrade route](./integration#the-address-for-websockets), and the path in each message is that of the [handler](./routing).

In a browser, use `wss://` when the page is loaded over HTTPS. Node.js needs version 22 or newer. For an older one, install a package such as `ws` and set `globalThis.WebSocket`.

## Send and receive

| Call | What it does |
|---|---|
| `call(event, path, data?)` | Send and wait. The promise has what the handler returns. |
| `send(event, path, data?)` | Send without waiting. You do not learn about an error. |
| `on(event, path, handler)` | Listen for messages from the server. Returns a function that stops it. |

`call()` takes the type of the reply, `on()` the type of the data: `client.call<{ sent: boolean }>(…)`.

The path in `on()` can end with `*`: `client.on('said', '/chat/*', …)` hears all rooms. The handler gets `{ event, path, params, data }`.

::: warning Wait for `onOpen`
`call()` fails at once with `503 Not connected` while there is no connection, also right after `createWsClient()`. Make the first call in `onOpen`. With `reconnect`, `send()` keeps its messages until the connection is there. Without it, they are lost.
:::

## When a call fails

`call()` rejects with a `WsClientError`, which has a `code` and a `message`:

| `code` | Reason |
|---|---|
| `503` | There is no connection, or it was lost while waiting. |
| `408` | No reply in time: 10 seconds, or `rpcTimeout` in milliseconds. |
| any other | The [error](./errors) of the handler. `404`: no handler fits. |

## After a lost connection

With `reconnect: true` the client connects again by itself: after 1 second, then 2, 4 and so on, up to 30 seconds between tries, without an end.

The server knows nothing of the old connection. Everything you did after connecting must be done again. `onOpen` runs after each connect, so it is the right place to join rooms. What was sent to the room in the meantime is lost: load it over HTTP if it matters.

A connection that the server refuses is tried again too. For the signed-out user, call `client.close()`.

## Subscribe

`subscribe(path)` does the joining for you, also after a reconnect. It sends the event `subscribe`, and `unsubscribe` at the end. The server needs a handler for both, or the client gets a 404:

```ts
@Message('subscribe', ':room')
subscribe() {
  useWsRooms().join()
}

@Message('unsubscribe', ':room')
unsubscribe() {
  useWsRooms().leave()
}
```

```ts
const unsubscribe = await client.subscribe('/chat/general')
client.on('said', '/chat/general', showMessage)

// later
unsubscribe()
```

## More

`onClose`, `onError`, `onReconnect`, other waiting times and your own message format are in the [reference of the client](https://wooks.moost.org/wsapp/client.html).

## Next

- [Authentication](./auth): connect as a signed-in user.
- [Testing](./testing): the same client in a test.
