# CORS and Security Headers

Two sets of headers that most APIs need: one lets a browser app on another domain call you, the other one tells browsers to be strict with your responses.

## CORS

A page on `https://app.example.com` may call an API on another domain only if the API allows it. Before a request that sends JSON or an `Authorization` header, the browser first asks with an `OPTIONS` request, the *preflight*. One global interceptor takes care of both:

```ts
// src/cors.ts
import { useHeaders, useRequest, useResponse } from '@wooksjs/event-http'
import { current, defineBeforeInterceptor, eventTypeKey, TInterceptorPriority } from 'moost'
import { httpKind } from '@moostjs/event-http'

const origins = ['https://app.example.com', 'http://localhost:5173']

export const cors = defineBeforeInterceptor((reply) => {
  if (current().get(eventTypeKey) !== httpKind.name) return // WebSocket, CLI, workflows

  const { origin, 'access-control-request-method': preflight } = useHeaders()
  const response = useResponse().setHeader('vary', 'Origin')
  if (!origin || !origins.includes(origin)) return

  response.enableCors(origin).setHeader('access-control-allow-credentials', 'true')

  if (useRequest().method === 'OPTIONS' && preflight) {
    response.setHeaders({
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
      'access-control-allow-headers': 'content-type, authorization',
      'access-control-max-age': '600', // seconds the browser remembers the answer
    })
    reply('') // 204, no route needed
  }
}, TInterceptorPriority.BEFORE_ALL)
```

```ts
// src/main.ts
import { Authenticate, defineAuthGuard, Get, MoostHttp, Post } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'
import { cors } from './cors'

@Controller('orders')
export class OrdersController {
  @Get('')
  list() {
    return []
  }

  @Authenticate(defineAuthGuard({ bearer: {} }, () => {}))
  @Post('')
  create() {
    return { id: 1 }
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.applyGlobalInterceptors(cors)
await app.registerControllers(OrdersController).init()
await http.listen(3000)
```

The preflight request, as a browser sends it:

```bash
curl -i -X OPTIONS http://localhost:3000/orders \
  -H 'origin: https://app.example.com' \
  -H 'access-control-request-method: POST' \
  -H 'access-control-request-headers: authorization'
```

```http
HTTP/1.1 204 No Content
vary: Origin
access-control-allow-origin: https://app.example.com
access-control-allow-credentials: true
access-control-allow-methods: GET, POST, PUT, PATCH, DELETE
access-control-allow-headers: content-type, authorization
access-control-max-age: 600
```

The call itself, here without a token. The refusal carries the headers too, so the browser app can read the error:

```bash
curl -i -X POST http://localhost:3000/orders -H 'origin: https://app.example.com'
```

```http
HTTP/1.1 401 Unauthorized
vary: Origin
access-control-allow-origin: https://app.example.com
access-control-allow-credentials: true
cache-control: no-store
content-type: application/json
content-length: 92
```

What to know when you change it:

- **In development, Vite answers preflight requests itself**, before your app sees them. Turn that off in `vite.config.ts` with `server: { cors: false }`, and your interceptor answers there too.
- **Priority `BEFORE_ALL`.** A preflight request has no credentials, so it must be answered before a [global guard](./guards#protect-the-whole-app-with-public-routes) refuses it.
- **`access-control-allow-credentials`** is needed only if the browser sends cookies (`fetch(url, { credentials: 'include' })`). Never send it together with an origin that you have not checked.
- **A public API without cookies** can allow everybody: `response.enableCors()` sends `*`. Leave out the credentials line and `vary` then.
- **Request headers** of your own, such as `x-tenant`, must be added to `access-control-allow-headers`, or the browser does not send the request.
- **Response headers** that the browser app wants to read, other than the basic ones, must be listed in `access-control-expose-headers`.
- CORS protects the users of browsers. It does not stop other programs from calling your API: that is what [authentication](./auth) is for.

## Security headers

`defaultHeaders` go on every response of your routes, errors included. `securityHeaders()` is a set that is recommended for most apps:

```ts
import { MoostHttp, securityHeaders } from '@moostjs/event-http'

export const http = new MoostHttp({
  defaultHeaders: {
    ...securityHeaders({
      strictTransportSecurity: 'max-age=31536000; includeSubDomains',
      crossOriginResourcePolicy: 'cross-origin',
    }),
    'x-app': 'orders',
  },
})
```

| Option | Header | Default |
|---|---|---|
| `contentSecurityPolicy` | `Content-Security-Policy` | `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'` |
| `crossOriginOpenerPolicy` | `Cross-Origin-Opener-Policy` | `same-origin` |
| `crossOriginResourcePolicy` | `Cross-Origin-Resource-Policy` | `same-origin` |
| `referrerPolicy` | `Referrer-Policy` | `no-referrer` |
| `xContentTypeOptions` | `X-Content-Type-Options` | `nosniff` |
| `xFrameOptions` | `X-Frame-Options` | `SAMEORIGIN` |
| `strictTransportSecurity` | `Strict-Transport-Security` | not sent |

Give a string to change a header, `false` to leave it out.

- `Strict-Transport-Security` makes browsers refuse plain HTTP for your domain for as long as you say. Turn it on only when the whole site runs on HTTPS.
- `Cross-Origin-Resource-Policy: same-origin` stops other sites from showing your images and files. Use `cross-origin` if they should.
- A handler can change one for its own response: `useResponse().setHeader(…)` or `.removeHeader(…)`.
- [`@SetHeader`](./response#headers) on a handler or a controller also replaces a default. A different value that the handler or an interceptor sets wins over both.
- `defaultHeaders` is read once, when `MoostHttp` is created.

In an app where Vite also serves pages and files, set the headers for the whole server instead, with the [`headers` option](./vite#response-headers) of the Vite plugin.

### Keep private data out of the browser cache

If most of your answers are private, make `no-store` the default, and allow caching where it is safe:

```ts
import { Get, MoostHttp, SetHeader } from '@moostjs/event-http'
import { Controller } from 'moost'

export const http = new MoostHttp({
  defaultHeaders: { 'cache-control': 'no-store' },
})

@Controller('countries')
export class CountriesController {
  @SetHeader('cache-control', 'public, max-age=3600')
  @Get('')
  list() {
    return ['France', 'Italy']
  }
}
```

`no-cache` is not enough here. When the user goes back to a page with the Back button, Chrome answers the requests that the page makes while it loads from its cache, even with expired data, without asking the server. So it may show the data of the last user after somebody else has signed in. An answer with `no-store` is never kept.

If only some answers of a handler may be cached, set the value in the handler and use no `@SetHeader`: a `no-store` that the handler sets looks like the default, so the decorator would replace it.

## Next steps

- [Authentication](./auth)
- [Body limits](./security)
- [Production](./production)
