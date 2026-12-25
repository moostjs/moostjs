# Request Data

A handler takes what it needs from the request as parameters. Each decorator below reads one thing.

```ts
import { Body, Get, Header, Post, Query } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  find(
    @Param('id') id: string,
    @Query('currency') currency: string | undefined,
    @Header('accept-language') language: string | undefined,
  ) {
    return { id, currency, language }
  }

  @Post('')
  create(@Body() order: { product: string }) {
    return { created: order }
  }
}
```

```bash
curl 'http://localhost:3000/orders/7?currency=EUR'
# {"id":"7","currency":"EUR"}
```

## All decorators

| Decorator | Gives you |
|---|---|
| `@Param(name)`, `@Params()` | one [route parameter](./routing#parameters), or all of them (from `moost`) |
| `@Query(name?)` | one [query](#query) value, or all of them |
| `@Header(name)` | a request header; write the name in **lowercase** |
| `@Cookie(name)` | the value of a cookie |
| `@Body()` | the parsed [body](#body) |
| `@RawBody()` | the body as a `Buffer` |
| `@UploadedFile()`, `@FormParts()`, `@BodyStream()` | [uploads](./uploads), read while they arrive |
| `@Authorization(field)` | a part of the [`Authorization` header](#authorization-header) |
| `@Ip()` | the address of the client, see [Client address behind a proxy](./client-ip) |
| `@IpList()` | `{ remoteIp, forwarded }`: the raw addresses, unchecked |
| `@Url()` | the address with its query, `/orders/7?currency=EUR` |
| `@Method()` | `GET`, `POST`, … |
| `@ReqId()` | a random id of this request (UUID) |
| `@Locale()` | the [language](#locale) of the request (from `moost`) |
| `@Req()` | the `IncomingMessage` of Node.js |

Everything without a note comes from `@moostjs/event-http`.

A missing value does not stop the request. A missing parameter, query value or header is `undefined`, a missing cookie is `null`. To refuse such a request, [validate](/validation/) it.

::: info
`@ReqId()` is always a fresh id. If your proxy sends one, read it with `@Header('x-request-id')`.
:::

## Query

```ts
import { Get, Query } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('search')
export class SearchController {
  @Get('')
  search(@Query('q') text: string, @Query() all: Record<string, string | string[]>) {
    return { text, all }
  }
}
// GET /search?q=lamp&page=2  →  {"text":"lamp","all":{"q":"lamp","page":"2"}}
```

- Values are strings. Turn them into numbers with a [pipe](/moost/pipes/) or with [validation](/validation/).
- Without a query, `@Query()` is `{}`.
- For a list, end the key with `[]`: `?tag[]=a&tag[]=b` gives `{ "tag[]": ["a", "b"] }` in `@Query()`.
- The same plain key twice (`?q=a&q=b`) is refused by `@Query()` with `400 Duplicate key "q"`.

## Body

What `@Body()` gives you depends on the `Content-Type` of the request:

| Content type | Value |
|---|---|
| `application/json` | the parsed JSON |
| `application/x-www-form-urlencoded` | an object of strings |
| `multipart/form-data` | an object of the fields. For files use [uploads](./uploads) |
| anything else, or none | a string; an empty body is `''` |

Broken JSON is a `400`, and so is an empty body sent as JSON. A body that is too large or too slow is refused too, see [Body limits](./security). How forms and lists are read is in the [Wooks guide](https://wooks.moost.org/webapp/body#forms).

The type you write (`{ product: string }`) is not checked at runtime. [Validation](/validation/) does that.

`@RawBody()` gives the bytes as they were sent, for example to check the signature of a webhook:

```ts
import { createHmac, timingSafeEqual } from 'node:crypto'
import { Header, HttpError, Post, RawBody } from '@moostjs/event-http'
import { Controller } from 'moost'

const SECRET = process.env.WEBHOOK_SECRET ?? 'test'

@Controller('webhooks')
export class WebhooksController {
  @Post('payment')
  payment(@RawBody() raw: Buffer, @Header('x-signature') signature = '') {
    const expected = createHmac('sha256', SECRET).update(raw).digest()
    const given = Buffer.from(signature, 'hex')
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new HttpError(401, 'Wrong signature')
    }
    return { event: JSON.parse(raw.toString()).event }
  }
}
```

## File uploads

`@Body()` and `@RawBody()` keep the whole body in memory. For files there is `@UploadedFile()`, which reads the file while you save it: see [File uploads](./uploads).

## Authorization header

To protect a route, use an [authentication guard](./auth). `@Authorization` is for the rare case that a handler itself needs a part of the header:

| Field | Value |
|---|---|
| `'type'` | the scheme: `Bearer`, `Basic`, … |
| `'raw'` | everything after the scheme |
| `'bearer'` | the **whole** header, `Bearer` included; `undefined` for another scheme |
| `'username'`, `'password'` | from Basic credentials; `undefined` for another scheme |

## Locale

`@Locale()` is the language to answer in, or `undefined` when nothing decides it. If you have registered a [translator](/moost/i18n), the language comes from `Accept-Language`, matched against the languages of the translator.

For a rule of your own, pass `resolveLocale`. It runs at most once per request, when something first asks for the language.

```ts
import { Get, MoostHttp, useAcceptLanguage } from '@moostjs/event-http'
import { useCookies } from '@wooksjs/event-http'
import { Controller, Locale } from 'moost'

export const http = new MoostHttp({
  // the visitor's own choice first, then the browser's
  resolveLocale: () =>
    useCookies().getCookie('lang') ?? useAcceptLanguage().negotiate(['en', 'de'], 'en'),
})

@Controller('greeting')
export class GreetingController {
  @Get('')
  greet(@Locale() locale: string) {
    return locale === 'de' ? 'Hallo' : 'Hello'
  }
}
```

`negotiate()` adds `Vary: Accept-Language` to the response, so that a cache keeps the languages apart. A workflow started by the request has the same language, and so has a [route called from code](./fetch). More in [Locale and translation](/moost/i18n).

## Outside of a handler

Services, interceptors and guards have no decorated parameters. There you call a function (a *composable*) that knows which request is being handled:

```ts
import { useCookies, useHeaders, useRequest, useUrlParams } from '@wooksjs/event-http'
import { Injectable } from 'moost'

@Injectable()
export class AuditService {
  describe() {
    const { method, url } = useRequest()
    const { 'user-agent': agent } = useHeaders()
    const page = useUrlParams().params().get('page')
    const theme = useCookies().getCookie('theme')
    return { method, url, agent, page, theme }
  }
}
```

They come from Wooks, the library below Moost. Add it to your project: `npm install @wooksjs/event-http`. All of them are described in the [Wooks guide](https://wooks.moost.org/webapp/composables/request).

A composable works in everything that the request calls, also after an `await`. Outside of a request it throws.

## As properties of the controller

All decorators of this page except `@Query` and the three for uploads also work on a property. The controller must then be created anew for every request: that is what `@Injectable('FOR_EVENT')` does, see [Dependency injection](/moost/di/).

```ts
import { Get, Header } from '@moostjs/event-http'
import { Controller, Injectable, Param } from 'moost'

@Injectable('FOR_EVENT')
@Controller('invoices')
export class InvoicesController {
  @Param('id')
  id!: string

  @Header('accept')
  accept?: string

  @Get(':id')
  find() {
    return { id: this.id, accept: this.accept }
  }
}
```

Properties are read **before** your guards run, parameters after them. Read the body in a parameter, so that a refused request is not read first.

## Next steps

- [Validation](/validation/): check the data before your handler runs
- [Responses](./response)
- [Write your own decorator](/moost/custom-decorators)
