# Custom Server

`http.listen(3000)` starts a plain HTTP server of Node.js. If you need something else, take the request handler and use it where you like.

```ts
import { createServer } from 'node:http'
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'

@Controller()
export class AppController {
  @Get('health')
  health() {
    return 'ok'
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(AppController).init()

const server = createServer(http.getServerCb())
http.getHttpApp().attachServer(server)
server.listen(3000)
```

`getServerCb()` returns a normal `(req, res)` function. `attachServer()` tells Moost about your server, so that [shutting down](/moost/app-dispose) the app closes it after the running requests. The function also fits a serverless platform for Node.js, or a test library such as `supertest`.

If the app has WebSockets, connect them too: `server.on('upgrade', http.getHttpApp().getUpgradeCb())`.

## HTTPS

```ts
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import type { MoostHttp } from '@moostjs/event-http'

export function listenHttps(http: MoostHttp, port: number) {
  const server = createServer(
    { key: readFileSync('key.pem'), cert: readFileSync('cert.pem') },
    http.getServerCb(),
  )
  http.getHttpApp().attachServer(server)
  server.listen(port)
}
```

Usually a proxy does this for you, see [Production](./production#behind-a-reverse-proxy).

## As a middleware of Express

Pass a function to `getServerCb()`, and it is called for every request that no Moost route matches. There you go on with the Express app:

```ts
import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import type { MoostHttp } from '@moostjs/event-http'

export function mountMoost(http: MoostHttp) {
  const nextOf = new WeakMap<object, NextFunction>()
  const moost = http.getServerCb((req) => nextOf.get(req)?.())

  const server = express()
  server.use((req: Request, res: Response, next: NextFunction) => {
    nextOf.set(req, next)
    moost(req, res)
  })
  server.use(express.json())
  server.get('/legacy', (_req, res) => {
    res.send('answered by Express')
  })
  return server
}
```

- Put Moost **before** `express.json()` and other body parsers. After them, the body is already read and Moost finds an empty one.
- Mounted with a path (`server.use('/api', …)`), Moost sees the address without `/api`.
- A request that no route matches never becomes a Moost event: no global interceptors run, no `404` is made, and [OpenTelemetry](/otel/) does not see it. In the function that you pass, use the raw `req` and `res`: composables do not work there.

The same function works for every server that has a `(req, res, next)` middleware.

## Bun and Deno

These runtimes give you a `Request` and want a `Response` back. That is `http.fetch()`. Create `app` and `http` as in the first example, without a server, and then:

::: code-group

```js [Bun]
Bun.serve({
  port: 3000,
  fetch: async (request, server) =>
    (await http.fetch(request, { remoteAddress: server.requestIP(request)?.address })) ??
    new Response('Not found', { status: 404 }),
})
```

```js [Deno]
Deno.serve(
  { port: 3000 },
  async (request, info) =>
    (await http.fetch(request, { remoteAddress: info.remoteAddr.hostname })) ??
    new Response('Not found', { status: 404 }),
)
```

:::

- `fetch()` gives `null` when no route matches.
- A `Request` does not say who sent it, so pass the address as `remoteAddress`. Without it, `@Ip()` is `''`, and [`trustProxy`](./client-ip) with addresses trusts nothing.
- Whether the connection is HTTPS is taken from the address of the request. If that is not right, add `encrypted: true`.
- The body is read into memory before the handler runs, so this is not the way for large [uploads](./uploads).
- WebSockets do not go through `fetch()`.

## Next steps

- [Production](./production)
- [WebSocket with HTTP](/wsapp/integration)
- [Call a route from code](./fetch)
