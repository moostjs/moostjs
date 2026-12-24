# Testing

Start the real app on a free port and talk to it with a client. This tests everything together: the upgrade route, guards, parameters, rooms and errors. The examples use Vitest. How to set it up for a Moost project is in [Testing](/moost/testing).

## Test a controller

This tests the chat of the [Quick Start](./quick-start):

```ts
// src/controllers/chat.controller.spec.ts
import { MoostHttp } from '@moostjs/event-http'
import { MoostWs } from '@moostjs/event-ws'
import { createWsClient, type WsClient } from '@wooksjs/ws-client'
import { Moost } from 'moost'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { ChatController } from './chat.controller'

const app = new Moost()
const clients: WsClient[] = []

async function connect() {
  const client = createWsClient('ws://localhost:4430/chat')
  clients.push(client)
  await new Promise<void>((resolve) => client.onOpen(resolve))
  return client
}

beforeAll(async () => {
  const http = app.adapter(new MoostHttp())
  app.adapter(new MoostWs({ httpApp: http }))
  app.registerControllers(ChatController)
  await app.init()
  await http.listen(4430)
})

afterAll(async () => {
  clients.forEach((client) => client.close())
  await app.dispose()
})
```

```ts
it('sends what somebody says to the others in the room', async () => {
  const [ann, bob] = [await connect(), await connect()]
  await ann.call('join', '/chat/general')
  await bob.call('join', '/chat/general')
  const heard = new Promise((resolve) => ann.on('said', '/chat/general', (m) => resolve(m.data)))

  expect(await bob.call('say', '/chat/general', { text: 'Hi' })).toEqual({ sent: true })
  expect(await heard).toEqual({ text: 'Hi' })
})

it('refuses an empty message', async () => {
  const ann = await connect()
  await expect(ann.call('say', '/chat/general', {})).rejects.toMatchObject({ code: 400 })
})
```

- Use one app per test file, and another port for each file.
- Close the clients and dispose the app at the end, or the test run does not stop.
- Start to listen (`ann.on`) before the other client sends.

## Test a refused connection

The `WebSocket` of Node.js can send headers, which a browser cannot. So a test can play a browser with a wrong page or without a cookie:

```ts
function tryToConnect(headers: Record<string, string>) {
  return new Promise<string>((resolve) => {
    const socket = new WebSocket('ws://localhost:4430/chat', { headers } as never)
    socket.onopen = () => {
      socket.close()
      resolve('connected')
    }
    socket.onerror = () => resolve('refused')
  })
}

it('takes only our own page with a login', async () => {
  const origin = 'https://chat.example'
  expect(await tryToConnect({ origin, cookie: 'sid=s-ann' })).toBe('connected')
  expect(await tryToConnect({ origin })).toBe('refused')
  expect(await tryToConnect({ origin: 'https://evil.example', cookie: 'sid=s-ann' })).toBe('refused')
})
```

Write this test for every upgrade route with a [guard](./auth).

## Test a function without a server

A function that uses `useWsMessage()` or `useWsConnection()` needs a message around it. `prepareTestWsMessageContext()` makes one:

```ts
import { prepareTestWsMessageContext, useWsMessage } from '@moostjs/event-ws'
import { useRouteParams } from '@wooksjs/event-core'

function readMessage() {
  const { data } = useWsMessage<{ text: string }>()
  return { room: useRouteParams<{ room: string }>().get('room'), text: data.text.trim() }
}

it('reads the room and the text', () => {
  const run = prepareTestWsMessageContext({
    event: 'say',
    path: '/chat/general',
    params: { room: 'general' },
    data: { text: ' Hi ' },
  })
  expect(run(readMessage)).toEqual({ room: 'general', text: 'Hi' })
})
```

`prepareTestWsConnectionContext()` does the same for code that runs in `@Connect()` or `@Disconnect()`. Nothing is sent in such a test. `useWsRooms()` and `useWsServer()` fail there with `No active WooksWs adapter` unless an adapter was created: test rooms with a real server, as above.

All options of the two functions are on the [Wooks site](https://wooks.moost.org/wsapp/testing.html).

## Next

- [Authentication](./auth): the guard tested above.
- [Client](./client): the calls of the client.
