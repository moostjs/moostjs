# HTTP API

Everything that `@moostjs/event-http` exports. How to use it is explained on the linked pages.

## `MoostHttp`

```ts
import { MoostHttp } from '@moostjs/event-http'

const http = new MoostHttp({ trustProxy: 1, compression: true })
```

### Options

| Option | Default | Meaning |
|---|---|---|
| `requestLimits` | 10 MB, 1 MB compressed, 100×, 10 s | [body limits](./security) |
| `defaultHeaders` | none | headers for every response, see [Security headers](./headers#security-headers) |
| `compression` | `false` | [compress responses](./compression) |
| `trustProxy` | `false` | the proxies to trust, see [Client address](./client-ip) |
| `proxyHeaders` | `'x-forwarded'` | or `'forwarded'`: which headers these proxies send |
| `transformErrorBody` | none | `(body, error, ctx) => body`, changes [every error body](./errors#change-the-body-of-every-error) |
| `exposeErrors` | `false` | `true` sends the text of [unexpected errors](./errors#unexpected-errors) to the client |
| `resolveLocale` | from `Accept-Language` | `() => string \| undefined`, the [language of a request](./request#locale) |
| `disposeTimeout` | `5000` | milliseconds that running requests get on [shutdown](./production#shutdown-time) |
| `router` | | `ignoreTrailingSlash`, `ignoreCase`, … see [Routing](./routing#trailing-slash-and-letter-case) |
| `forwardHeaders` | `DEFAULT_FORWARD_HEADERS` | request headers that a [call from code](./fetch#header-forwarding) takes over; `false` for none |
| `logger` | the Wooks logger | the logger for messages of the HTTP server |
| `responseClass` | `WooksHttpResponse` | your own class for [rendering errors](https://wooks.moost.org/webapp/composables/response#content-negotiation) |

Instead of options, you can pass a `WooksHttp` that you have created with `createHttpApp()`. It is used as it is. Then set these on it yourself: the translation of errors, the language from `Accept-Language`, and the handler for unknown addresses (global interceptors do not see them).

### Methods

| Method | |
|---|---|
| `listen(port?, hostname?, …)` | starts a server. Takes what `server.listen()` of Node.js takes. The promise resolves when it is listening, and rejects if it cannot (`EADDRINUSE`) |
| `getServerCb(onNoMatch?)` | the `(req, res)` function for a [server of your own](./custom-server) |
| `request(input, init?)` | [calls a route](./fetch), gives a `Response` or `null` |
| `fetch(request, peer?)` | the same for a `Request`; `peer` is `{ remoteAddress?, encrypted? }` |
| `invoke(method, path, options?)` | [calls a route inside the current request](./fetch#invoke) |
| `withHttpContext(req, res, fn)` | runs `fn` as if it handled this request, without a route. For [server rendering](./ssr-data#without-the-plugin) of your own |
| `getHttpApp()` | the `WooksHttp` below. `getHttpApp().getServer()` is the server of Node.js |
| `pathBuilders` | functions that [build the address of a route](./routing#build-the-address-of-a-route) |

### Inject it

With `MoostHttp` attached, other classes can ask for these in the constructor: `MoostHttp`, `WooksHttp` (from `@wooksjs/event-http`), and the `Server` of `node:http` or `node:https`. The server exists only after `listen()` or `attachServer()`: a class that asks for it earlier, such as a controller during `init()`, stops the start of the app. To avoid that, take `MoostHttp` and call `getHttpApp().getServer()` when you need the server.

## Decorators

| Routes | |
|---|---|
| `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@All` `(path?)` | [routes](./routing) |
| `@HttpMethod(method, path?)` | a route for any method |
| `@Upgrade(path?)` | a [WebSocket](/wsapp/) handshake |

| Request | |
|---|---|
| `@Query(name?)`, `@Header(name)`, `@Cookie(name)`, `@Authorization(field)` | [request data](./request) |
| `@Body()`, `@RawBody()` | the [body](./request#body) |
| `@UploadedFile(field \| options)`, `@FormParts(options?)`, `@BodyStream(options?)` | [uploads](./uploads) |
| `@Url()`, `@Method()`, `@ReqId()`, `@Ip()`, `@IpList()`, `@Req()` | about the request |

`@Param`, `@Params` and `@Locale` come from `moost`.

| Response | |
|---|---|
| `@SetStatus(code, { force? })` | a fixed [status](./response#status) |
| `@SetHeader(name, value, { when?, status?, force? })` | a fixed [header](./response#headers) |
| `@SetCookie(name, value, attributes?)` | a fixed [cookie](./response#cookies) |
| `@StatusRef()`, `@HeaderRef(name)`, `@CookieRef(name)`, `@CookieAttrsRef(name)` | set them from the handler |
| `@Res({ passthrough? })` | the [raw response](./response#the-raw-response) |
| `@Compress(value?)` | [compression](./compression) of this route |

| Protection | |
|---|---|
| `@Authenticate(guard)` | an [authentication guard](./auth) |
| `@BodySizeLimit(bytes)`, `@CompressedBodySizeLimit(bytes)`, `@BodyReadTimeoutMs(ms)` | [body limits](./security) |

## Functions

| Function | |
|---|---|
| `defineAuthGuard(transports, handler)` | an [authentication guard](./auth). The class form is `AuthGuard` |
| `extractTransports(transports)` | reads the credentials in [a guard of your own](./guards#protect-the-whole-app-with-public-routes); throws `401` if there are none |
| `globalBodySizeLimit(bytes)`, `globalCompressedBodySizeLimit(bytes)`, `globalBodyReadTimeoutMs(ms)` | [body limits](./security#from-a-shared-package) as global interceptors |
| `securityHeaders(options?)` | the recommended [security headers](./headers#security-headers) |
| `prerenderJson(value, { etag? })` | serialize [a large object once](./compression#json-that-is-already-a-string) |
| `isCompressibleType(contentType)` | the default filter of the [compression](./compression#options) |
| `getDefaultHttpStatus(method, hasBody)` | the [status](./response#status) that a response gets by itself. `DEFAULT_HTTP_STATUS` is the table behind it |
| `enableLocalFetch(http)` | lets `fetch('/…')` in the same process [call your routes](./ssr-data#which-calls-stay-inside-the-server); returns a function that undoes it |
| `useAcceptLanguage()` | picks a language from [`Accept-Language`](./request#locale) |
| `useHttpContext()` | the context of the current request, for [composables of your own](https://wooks.moost.org/webapp/more-hooks#http-context-access) |

## Classes and values

- `HttpError(status, message | body)`: [errors](./errors). `error.body` is what the client gets.
- `BodyPart`: an [uploaded file or a form field](./uploads#the-uploaded-file).
- `AuthGuard`: the base class for [guards with injected services](./auth#a-guard-with-injected-services).
- `DEFAULT_FORWARD_HEADERS`: `authorization`, `cookie`, `accept-language`, `x-forwarded-for`, `x-request-id`.
- `httpKind`: the kind of HTTP events. `current().get(eventTypeKey) === httpKind.name` tells whether an interceptor handles an HTTP request.

## Types

| For | Types |
|---|---|
| `MoostHttp` | `TMoostHttpOptions`, `TMoostHttpInvokeOptions`, `THttpHandlerMeta`, `TFetchPeer`, `TTransformErrorBody` |
| references in handlers | `TStatusRef`, `THeaderRef`, `TCookieRef`, `TCookieAttributes` |
| errors | `THttpErrorBody` |
| cookies and caching | `TCookieAttributesInput`, `TSetCookieData`, `TCacheControl` |
| uploads | `TFileOptions`, `TPartsOptions`, `TPartsLimits`, `TBodyStreamOptions` |
| proxies | `TTrustProxy`, `TTrustProxyCapped`, `TTrustProxyFn`, `TProxyHeaders`, `TForwardedInfo` |
| compression | `THttpCompressionOptions`, `THttpCompressionEncoding`, `TPrerenderJsonOptions` |
| security headers | `SecurityHeadersOptions` |
| guards | `TAuthTransportDeclaration`, `TAuthTransportValues`, `TAuthTransportBearer`, `TAuthTransportBasic`, `TAuthTransportApiKey`, `TAuthTransportCookie`, `TAuthGuardDef`, `TAuthGuardClass`, `TAuthGuardHandler` |

## Next steps

- [HTTP overview](./)
- [Composables of Wooks](https://wooks.moost.org/webapp/composables/)
