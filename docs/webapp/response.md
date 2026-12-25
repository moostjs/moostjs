# Responses

What a handler returns is the response. Decorators and a few functions set the status, the headers and the cookies.

```ts
import { Get, Post, SetHeader, SetStatus } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get('')
  list() {
    return [{ id: 1 }] // 200, application/json
  }

  @Post('export')
  @SetStatus(202)
  @SetHeader('x-queue', 'exports')
  export() {
    return { queued: true } // 202 instead of 201
  }
}
```

## What you can return

| Value | Sent as |
|---|---|
| object, array | `application/json` |
| string, number, boolean | `text/plain`; for HTML [set the type](#in-one-place-useresponse) |
| `undefined`, `null`, `''` | an empty response, `204` |
| `Buffer`, `Uint8Array` | the bytes; set the `content-type` yourself |
| Node.js `Readable` | streamed; set the `content-type` yourself |
| fetch `Response` | with its own status, headers and body |
| an `Error` | an [error response](./errors) |

A promise is awaited, so handlers can be `async`. `content-length` is set for you, except for streams.

::: warning
A web `ReadableStream` is not recognized and is sent as `{}`. Return `Readable.fromWeb(stream)` (from `node:stream`) or `new Response(stream)`.
:::

## Status

Without a status of your own, a response with a body gets `200`, or `201` for a `POST`. A response without a body gets `204`. The rule is exported as [`getDefaultHttpStatus`](./api#functions).

`@SetStatus(202)` sets a fixed one. It applies to a successful response only: a thrown error keeps its own status. If the handler has already set a status, that one stays, unless you write `@SetStatus(202, { force: true })`.

When the status depends on what happens, take a reference to it:

```ts
import { Get, StatusRef } from '@moostjs/event-http'
import type { TStatusRef } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('exports')
export class ExportsController {
  @Get(':id')
  status(@Param('id') id: string, @StatusRef() status: TStatusRef) {
    if (id === '1') return { done: true } // 200
    status.value = 202
    return { done: false } // 202
  }
}
```

## Headers

`@SetHeader(name, value, options?)` sets a fixed header, on successful responses only. It replaces a header of the app's [`defaultHeaders`](./headers#security-headers), but not one that the handler or an interceptor has set. The options change that:

| Option | Effect |
|---|---|
| `when: 'error'` | only on error responses |
| `when: 'always'` | on both |
| `status: 404` | only when the response is sent with this status |
| `force: true` | replaces a header that is already set |

For a value that you compute, use `@HeaderRef`, or the function `useResponse()` shown [below](#in-one-place-useresponse):

```ts
import { Get, HeaderRef } from '@moostjs/event-http'
import type { THeaderRef } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('reports')
export class ReportsController {
  @Get('')
  report(@HeaderRef('x-generated-at') generatedAt: THeaderRef) {
    generatedAt.value = new Date().toISOString()
    return { total: 3 }
  }
}
```

Error responses are never cached, see [Errors](./errors#caching).

## Cookies

```ts
import { CookieAttrsRef, CookieRef, Get, Post, SetCookie } from '@moostjs/event-http'
import type { TCookieAttributes, TCookieRef } from '@moostjs/event-http'
import { randomUUID } from 'node:crypto'
import { Controller } from 'moost'

@Controller('preferences')
export class PreferencesController {
  @Get('dark')
  @SetCookie('theme', 'dark', { maxAge: '30d', path: '/', sameSite: 'Lax' })
  dark() {
    return 'saved'
  }

  @Post('visitor')
  visitor(
    @CookieRef('visitor') cookie: TCookieRef,
    @CookieAttrsRef('visitor') attrs: { value: TCookieAttributes },
  ) {
    cookie.value = randomUUID()
    attrs.value = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' }
    return { ok: true }
  }
}
```

`@SetCookie` works on successful responses only, and does not replace a cookie that the handler has set.

The attributes are `maxAge`, `expires`, `domain`, `path`, `secure`, `httpOnly` and `sameSite`. `maxAge` is a number of **seconds** or a time string: `'30m'`, `'1.5h'`, `'1d12h'`. `0` deletes the cookie. Digits in quotes (`'3600'`) are refused with a `TypeError`. The same units work for `maxAge` and `sMaxage` of a `Cache-Control` header. All of them: [Durations](https://wooks.moost.org/webapp/cookies#durations).

## In one place: `useResponse()`

`useResponse()` sets everything from inside a handler, a service or an interceptor. It comes from Wooks: `npm install @wooksjs/event-http`.

```ts
import { Get } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { Controller } from 'moost'

@Controller('invoices')
export class InvoicesController {
  @Get('old')
  moved() {
    useResponse().setStatus(301).setHeader('location', '/invoices')
  }

  @Get('')
  csv() {
    useResponse()
      .setContentType('text/csv; charset=utf-8')
      .setHeader('content-disposition', 'attachment; filename="invoices.csv"')
      .setCacheControl({ private: true, maxAge: '10m' })
    return 'id,total\n1,20\n'
  }
}
```

A string with a `content-type` of your own is sent unchanged. So JSON that you have already serialized goes out as a string with `application/json`. All methods: [Wooks guide](https://wooks.moost.org/webapp/composables/response).

## Streams and server-sent events

Return a `Readable` and it is sent piece by piece. This is also how you push events to a browser (`EventSource`):

```ts
import { Get } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { Controller } from 'moost'
import { Readable } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'

async function* ticks() {
  try {
    for (let i = 1; ; i++) {
      yield `data: ${JSON.stringify({ tick: i })}\n\n`
      await sleep(1000)
    }
  } finally {
    // the client has left: release what you hold
  }
}

@Controller('events')
export class EventsController {
  @Get('')
  events() {
    useResponse()
      .setHeader('content-type', 'text/event-stream')
      .setHeader('cache-control', 'no-store')
    return Readable.from(ticks())
  }
}
```

An open stream delays the shutdown of the app. How to end it first: [Shutdown](/moost/app-dispose#drain-hooks). How to send events from another part of the app, and stop when the client has left: [Wooks guide](https://wooks.moost.org/webapp/streaming#server-sent-events).

## Answer only when something has changed

Set an `etag` (or `last-modified`), and a client that already has this version gets a `304` without a body. You do not compare anything yourself.

```ts
import { Get } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { Controller } from 'moost'

@Controller('price-list')
export class PriceListController {
  private readonly list = { version: 3, lamp: 20 }

  @Get('')
  read() {
    useResponse()
      .setHeader('etag', `"${this.list.version}"`)
      .setHeader('cache-control', 'private, no-cache')
    return this.list
  }
}
```

This works for a `200` answer to `GET` and `HEAD`. If the request says `If-Match` or `If-Unmodified-Since` and that is not true, the answer is `412`. The details are in the [Wooks guide](https://wooks.moost.org/webapp/caching#conditional-get-304).

The same tag keeps two people from overwriting each other's changes: see [Refuse a stale write](https://wooks.moost.org/webapp/lost-updates). For tables of Atscript DB, a [version field](https://db.atscript.dev/http/concurrency) does it.

## The raw response

`@Res()` gives you the `ServerResponse` of Node.js. Then **you** send the response, and what the handler returns is ignored. With `{ passthrough: true }` you only get access to it, and the return value is sent as usual.

```ts
import type { ServerResponse } from 'node:http'
import { Get, Res } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('raw')
export class RawController {
  @Get('')
  manual(@Res() res: ServerResponse) {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('sent by hand')
  }

  @Get('mixed')
  mixed(@Res({ passthrough: true }) res: ServerResponse) {
    res.setHeader('x-custom', 'yes')
    return { data: 'sent by Moost' }
  }
}
```

## As properties of the controller

On a controller that is created anew for every request ([`FOR_EVENT`](/moost/di/)), the status, headers and cookies can be properties. Assign to one and it is set. An initial value is sent with **every** response of this controller, so leave it out unless you want that.

```ts
import { CookieRef, HeaderRef, Post, StatusRef } from '@moostjs/event-http'
import { Controller, Injectable } from 'moost'

@Injectable('FOR_EVENT')
@Controller('carts')
export class CartsController {
  @StatusRef()
  status!: number

  @HeaderRef('x-cart')
  cartHeader!: string

  @CookieRef('cart')
  cartCookie!: string

  @Post('')
  create() {
    this.status = 202
    this.cartHeader = 'c1'
    this.cartCookie = 'c1'
    return { id: 'c1' }
  }
}
```

`@CookieAttrsRef` works the same way for the attributes of a cookie.

::: info Controllers with other events
The decorators of this page act on HTTP requests only. If a controller also has CLI commands, workflow steps or WebSocket messages, these are left alone.
:::

## Next steps

- [Errors](./errors)
- [Compression](./compression)
- [Static files](./static)
