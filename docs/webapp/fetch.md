# Call a Route from Code

Your own code can call a route without the network: from another handler, from a test, or while a page is rendered on the server. Guards, pipes, validation and the handler all run, as for a normal request.

There are two ways:

| | Use it |
|---|---|
| `http.request('/orders')` | everywhere. It is a separate request and gives you a `Response` |
| `http.invoke('POST', '/orders/close')` | inside a request. The route sees the same user and headers, and you get the value that its handler returned |

## `request()`: like `fetch`, without the network

```ts
// src/orders.ts
import { Body, Get, MoostHttp, Post } from '@moostjs/event-http'
import { Controller, Moost, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  find(@Param('id') id: string) {
    return { id }
  }

  @Post('')
  create(@Body() order: { product: string }) {
    return { created: order.product }
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(OrdersController).init()

const found = await http.request('/orders/7')
console.log(found?.status, await found?.json()) // 200 { id: '7' }

const created = await http.request('/orders', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ product: 'Lamp' }),
})
console.log(created?.status, await created?.json()) // 201 { created: 'Lamp' }

console.log(await http.request('/unknown')) // null
```

- It takes what `fetch` takes: an address (a relative one is enough) or a `Request`, and the options.
- If no route matches, the result is `null`, not a `404`. Nothing has run then, and the body of a `Request` is still unread, so you can send it elsewhere.
- The server does not have to listen. That makes it the easiest way to [test](/moost/testing) a controller.
- `@Ip()` is `''`, because there is no connection. Called while another request is handled, the route sees the address, the protocol, the host and the language of that client.

`http.fetch(request)` is the same for a ready `Request` object. It also connects Moost to [Bun, Deno and other runtimes](./custom-server#bun-and-deno) that work with `Request` and `Response`.

::: warning `json()` gives the object of the handler
It is the same object, not a copy, and nothing in it was converted: a `Date` is still a `Date`. Do not change it. For what a real client gets, use `JSON.parse(await response.text())`. More: [The answer](https://wooks.moost.org/webapp/fetch#the-answer) in the Wooks docs.
:::

## Headers that `request()` takes over {#header-forwarding}

Called while another request is handled, `request()` and `fetch()` act for the same user. They take over these headers of that request: `authorization`, `cookie`, `accept-language`, `x-forwarded-for`, `x-request-id`. A header that you set yourself wins. Cookies that the inner route sets are added to the response of the outer one.

To take over more, extend the list:

```ts
import { DEFAULT_FORWARD_HEADERS, MoostHttp } from '@moostjs/event-http'

export const http = new MoostHttp({
  forwardHeaders: [...DEFAULT_FORWARD_HEADERS, 'x-tenant'],
})
```

::: warning Your list replaces the default one
With `forwardHeaders: ['x-tenant']` alone, the inner request has no credentials any more. `false` turns forwarding off.
:::

### While a page is rendered on the server {#ssr-viewer-identity}

The [Vite plugin](./vite) does the same for a plain `fetch('/api/…')` in a page: see [Load data for a page](./ssr-data).

## `invoke()`: inside the current request {#invoke}

A handler can hand a part of its work to another route:

```ts
import { Body, MoostHttp, Post } from '@moostjs/event-http'
import { Controller, useControllerContext } from 'moost'

@Controller('orders')
export class OrdersController {
  @Post('close')
  close(@Body() body: { ids: number[] }) {
    return { closed: body.ids.length }
  }

  @Post('close-many')
  async closeMany(@Body() body: { ids: number[] }) {
    const http = await useControllerContext().instantiate(MoostHttp)
    let closed = 0
    for (let i = 0; i < body.ids.length; i += 100) {
      const ids = body.ids.slice(i, i + 100)
      const result = await http.invoke<{ closed: number }>('POST', '/orders/close', {
        body: { ids },
      })
      closed += result.closed
    }
    return { closed }
  }
}
```

The path is the full address of the route, with every prefix. The result is what the handler returned, or what an interceptor [replied](/moost/interceptors#answer-without-the-handler) in its place. An error is thrown to you. If no route matches, that is an `HttpError(404)`.

| The route has its own | The route shares with you |
|---|---|
| body: what you pass, otherwise empty | headers, cookies, credentials |
| route parameters | address and query of the current request |
| `FOR_EVENT` instances, gone when it is done | the values stored in the request, such as the [signed-in user](./auth) |

Status, headers and cookies that the route sets are thrown away. Only what it writes to the raw response directly would reach the client.

| Option | Meaning |
|---|---|
| `body` | the value for `@Body()`. `@RawBody()` gets it as JSON |
| `rawBody` | the bytes for `@RawBody()`. Without `body`, they are also parsed for `@Body()` |
| `contentType` | the type of the body; for an object `application/json` |
| `isolate` | stored values (keys or composables) that the route must not take from you but work out itself |
| `prepare` | `(ctx) => void`, called before the route runs: store more values, or keep `ctx` to read later what the route has stored |

To call a method of another controller that is not a route, see [Controller context](/moost/controller-context).

## Next steps

- [Testing](/moost/testing)
- [Custom server](./custom-server)
- [Load data for a page on the server](./ssr-data)
