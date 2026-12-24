# Reading Request Data

Moost provides **resolver decorators** that extract values from the incoming request and inject them into your handler parameters. Each decorator corresponds to a different part of the HTTP request.

## Route parameters

Covered in detail on the [Routing & Handlers](./routing) page:

```ts
@Get('users/:id')
getUser(
    @Param('id') id: string,       // single parameter
    @Params() all: { id: string }, // all parameters as object
) { /* ... */ }
```

## Query parameters

```ts
import { Get, Query } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller()
export class SearchController {
    @Get('search')
    search(
        @Query('q') query: string,               // single query param
        @Query() params: Record<string, string>, // all query params
    ) {
        return { query, params }
    }
}
```

```bash
curl "http://localhost:3000/search?q=moost&limit=10"
# { "query": "moost", "params": { "q": "moost", "limit": "10" } }
```

`@Query('name')` returns `undefined` if the parameter is missing. `@Query()` returns an empty object `{}` when there are no query parameters at all, so a query DTO with only optional fields validates as is, and a missing required field is reported per field.

## Headers

```ts
import { Get, Header } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller()
export class ExampleController {
    @Get('test')
    test(@Header('content-type') contentType: string) {
        return { contentType }
    }
}
```

Pass the header name in **lowercase** — Node.js normalizes incoming header names to lowercase, and the lookup is an exact key match. `@Header('Content-Type')` returns `undefined`.

## Cookies

```ts
import { Get, Cookie } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller()
export class ExampleController {
    @Get('profile')
    profile(@Cookie('session') session: string) {
        return { session }
    }
}
```

## Request body

For `POST`, `PUT`, and `PATCH` requests, use `@Body()` to get the parsed body. Moost automatically detects JSON, form-encoded, and text content types.

```ts
import { Post, Body } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('users')
export class UserController {
    @Post('')
    create(@Body() data: { name: string, email: string }) {
        return { created: data }
    }
}
```

For the raw body as a `Buffer`, use `@RawBody()`:

```ts
import { Post, RawBody } from '@moostjs/event-http'

@Post('upload')
upload(@RawBody() raw: Buffer) {
    // process raw bytes
}
```

## File uploads

`@Body()` and `@RawBody()` hold the whole body in memory. For files, use `@UploadedFile()`: the file is read as you save it, only as fast as you write it.

```ts
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { BodyPart, Post, UploadedFile } from '@moostjs/event-http'
import { Controller } from 'moost'

const UPLOADS = '/var/data/uploads'

@Controller('documents')
export class DocumentController {
    @Post('')
    async upload(@UploadedFile({ maxSize: 50 * 1024 * 1024 }) file: BodyPart) {
        const id = randomUUID()
        const bytes = await file.saveTo(join(UPLOADS, id))
        return { id, bytes, name: file.filename, type: file.contentType }
    }
}
```

The endpoint takes both ways a client sends a file:

```ts
await fetch('/documents', { method: 'POST', body: file }) // the file is the body

const form = new FormData() // or an HTML form with enctype="multipart/form-data"
form.append('document', file)
await fetch('/documents', { method: 'POST', body: form })
```

Of a form, you get the first file, or that of a field you name: `@UploadedFile('document')`. A form without it is a `400`; other fields are not read.

Guards run first: a request they refuse is answered before its file is read.

### A `BodyPart`

| Member | |
|---|---|
| `saveTo(path)` | Writes a file, resolves to its size in bytes. A refused or broken upload leaves no file behind |
| `text(maxSize?)` | The content as a string; more than `maxSize` bytes (1 000 000) is a `413` |
| `stream` | The content as a Node `Readable`, for example to send it on to object storage |
| `filename` | The name the client sent; `undefined` for a text field or when the file is the body, `''` for a file input left empty |
| `contentType` | The type the client declared |
| `name` | The form field (`''` when the file is the body) |

::: warning
`filename` and `contentType` are whatever the client sent. Do not use `filename` as a path, and check the content if its type matters.
:::

### Fields and several files

`@FormParts()` gives the fields and files of a form one after the other, in the order the client sent them. Read a part before you go on to the next one; a part you do not read is skipped.

```ts
@Post('album')
async album(@FormParts({ maxSize: 200 * 1024 * 1024 }) parts: AsyncIterable<BodyPart>) {
    const saved: string[] = []
    let title = ''
    for await (const part of parts) {
        if (part.filename) {
            const id = randomUUID()
            await part.saveTo(join(UPLOADS, id))
            saved.push(id)
        } else if (part.name === 'title') {
            title = await part.text()
        }
    }
    return { title, saved }
}
```

Any other content type than `multipart/form-data` is a `415`.

### The raw stream

`@BodyStream()` gives the body as a Node `Readable`:

```ts
import type { Readable } from 'node:stream'

@Put('backups/:id')
async backup(@Param('id') id: string, @BodyStream({ maxSize: 5e9 }) body: Readable) {
    await storage.put(id, body)
}
```

### Limits

| Option | Default | |
|---|---|---|
| `maxSize` | `maxInflated` (10 MB) | The whole body, `413` |
| `maxPartSize` | none | One part (`@FormParts()` only), `413` |
| `maxParts` | 255 | Number of parts (`@FormParts()` only), `413` |
| `readTimeoutMs` | `readTimeoutMs` (10 s) | No bytes from the client for this long, `408` |

The defaults are the [body limits](./security) of the app, the controller and the handler. A slow disk or storage does not count towards `readTimeoutMs`.

::: tip Uploads longer than five minutes
Node itself ends a request that takes longer than `server.requestTimeout`, 300 seconds by default, however steadily it arrives. Raise it (or turn it off with `0`) if clients upload very large files or have slow connections:

```ts
await http.listen(3000)
http.getHttpApp().getServer()!.requestTimeout = 0
```
:::

## Authorization header

The `@Authorization` decorator extracts specific parts of the `Authorization` header:

```ts
import { Get, Authorization } from '@moostjs/event-http'

@Get('profile')
profile(
    @Authorization('bearer') token: string,    // full Authorization header incl. "Bearer " prefix (undefined unless scheme is bearer)
    @Authorization('type') authType: string,   // "Bearer", "Basic", etc.
) { /* ... */ }

@Get('login')
login(
    @Authorization('username') user: string,   // from Basic auth
    @Authorization('password') pass: string,   // from Basic auth
    @Authorization('raw') credentials: string, // credentials with the scheme prefix stripped
) { /* ... */ }
```

::: tip
For production authentication, use the declarative [Authentication Guards](./auth) system instead of manually parsing the `Authorization` header.
:::

## URL and HTTP method

```ts
import { Get, Url, Method } from '@moostjs/event-http'

@Get('info')
info(
    @Url() url: string,       // e.g. "/info?page=1"
    @Method() method: string, // e.g. "GET"
) {
    return { url, method }
}
```

## Request ID

Every request gets a unique UUID, useful for logging and tracing:

```ts
import { Get, ReqId } from '@moostjs/event-http'

@Get('test')
test(@ReqId() requestId: string) {
    return { requestId } // e.g. "a1b2c3d4-..."
}
```

## IP address

```ts
import { Get, Ip, IpList } from '@moostjs/event-http'

@Get('client')
client(
    @Ip() ip: string,                          // client IP, per the app's trustProxy setting
    @IpList() ips: { remoteIp: string, forwarded: string[] }, // raw: socket peer + x-forwarded-for chain
) {
    return { ip, ips }
}
```

`@Ip()` follows the app-level `trustProxy` option. By default no proxy is trusted and `@Ip()` is the socket peer — forwarding headers are ignored, because any client can send them. Behind a reverse proxy or load balancer, tell the HTTP adapter what to trust:

```ts
import { MoostHttp } from '@moostjs/event-http'

const http = new MoostHttp({
    trustProxy: 1,            // one proxy in front (Caddy, nginx, a cloud load balancer)
    // trustProxy: ['loopback', '10.0.0.0/8'],   // or: the proxies' addresses / CIDRs
    // trustProxy: { addresses: '10.0.0.0/8', hops: 1 }, // or: both, when clients share the proxies' range
    // trustProxy: (addr, hop) => hop < 2,        // or: a predicate
    // proxyHeaders: 'forwarded',                 // read RFC 7239 `Forwarded` instead of X-Forwarded-*
})
```

The client is the right-most `X-Forwarded-For` hop that is not trusted. The same setting drives `useRequest().protocol()` and `host()` (`X-Forwarded-Proto` / `X-Forwarded-Host`). IPv4-mapped addresses (`::ffff:10.0.0.5`) are returned as plain IPv4, and `@Ip()` is `''` when the client is unknown (an in-process [fetch](./fetch) without a peer, or a malformed entry written by a trusted proxy). `@IpList()` returns the raw, unvalidated values — never use it for access decisions. The wooks guide [Proxy Trust](https://wooks.moost.org/webapp/proxy-trust.html) covers every `trustProxy` form and when to cap an address list with `hops` (the type of the `{ addresses, hops }` form is exported as `TTrustProxyCapped`).

::: warning Deprecated: `@Ip({ trustProxy: true })`
The per-decorator option trusts exactly **one** proxy hop (the right-most `X-Forwarded-For` entry). Configure `trustProxy` on `MoostHttp` and use `@Ip()` instead.
:::

## Locale

`@Locale()` (from `moost`) resolves the locale of the current event — `useLocale().get()`, or `undefined` when nothing set one. With a translator registered (`setTranslator()`), `MoostHttp` picks it from `Accept-Language` among the translator's locales (the first one by default); pass `resolveLocale` for your own policy (see [Locale and Translation](/moost/i18n#the-locale-of-a-request)):

```ts
import { Locale } from 'moost'
import { Get, MoostHttp, useAcceptLanguage } from '@moostjs/event-http'

const http = new MoostHttp({
    // your policy: e.g. ?lang, a cookie or the user profile first, then Accept-Language
    resolveLocale: () => useAcceptLanguage().negotiate(['en', 'de', 'fr'], 'en'),
})

@Get('greeting')
greeting(@Locale() locale: string) {
    return locale === 'de' ? 'Hallo' : 'Hello'
}
```

`resolveLocale` runs lazily, on the first read in a request. `useAcceptLanguage().negotiate()` adds `Vary: Accept-Language` to the response. A workflow or an in-process `fetch()` started from the request reads the request's locale.

## Raw Node.js request

When you need direct access to the underlying `IncomingMessage`:

```ts
import { Get, Req } from '@moostjs/event-http'
import type { IncomingMessage } from 'http'

@Get('raw')
raw(@Req() request: IncomingMessage) {
    return { httpVersion: request.httpVersion }
}
```

## Resolver decorators summary

| Decorator | Returns | Import from |
|---|---|---|
| `@Param(name)` | Route parameter value | `moost` |
| `@Params()` | All route params as object | `moost` |
| `@Query(name?)` | Query parameter(s) | `@moostjs/event-http` |
| `@Header(name)` | Request header value | `@moostjs/event-http` |
| `@Cookie(name)` | Cookie value | `@moostjs/event-http` |
| `@Body()` | Parsed request body | `@moostjs/event-http` |
| `@RawBody()` | Raw body as `Buffer` | `@moostjs/event-http` |
| `@UploadedFile(field?)` | One uploaded file (`BodyPart`) | `@moostjs/event-http` |
| `@FormParts(opts?)` | Fields and files of a form (`AsyncIterable<BodyPart>`) | `@moostjs/event-http` |
| `@BodyStream(opts?)` | The body as a `Readable` | `@moostjs/event-http` |
| `@Authorization(field)` | Auth header field | `@moostjs/event-http` |
| `@Url()` | Requested URL | `@moostjs/event-http` |
| `@Method()` | HTTP method string | `@moostjs/event-http` |
| `@ReqId()` | Request UUID | `@moostjs/event-http` |
| `@Ip()` | Client IP address (per the app's `trustProxy`) | `@moostjs/event-http` |
| `@Locale()` | Locale of the event (`useLocale().get()`) | `moost` |
| `@IpList()` | `{ remoteIp, forwarded }` IP object | `@moostjs/event-http` |
| `@Req()` | Raw `IncomingMessage` | `@moostjs/event-http` |

Resolver decorators, except the three for [uploads](#file-uploads), can also be used as **property decorators** on `FOR_EVENT`-scoped controllers. See [Dependency Injection](./di) for details.
