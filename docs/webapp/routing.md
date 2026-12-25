# Routing

A route is a method of a controller with an HTTP decorator. Its address is the prefix of the [controller](/moost/controllers) plus the path of the decorator.

```ts
import { Delete, Get, Post } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get('')
  list() {
    return [] // GET /orders
  }

  @Get(':id')
  find(@Param('id') id: string) {
    return { id } // GET /orders/123
  }

  @Post('')
  create() {
    return { created: true } // POST /orders
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return { deleted: id } // DELETE /orders/123
  }
}
```

## Methods {#http-method-decorators}

| Decorator | Answers |
|---|---|
| `@Get(path?)`, `@Post(path?)`, `@Put(path?)`, `@Patch(path?)`, `@Delete(path?)` | that method |
| `@All(path?)` | every method, `HEAD` and `OPTIONS` included |
| `@HttpMethod(method, path?)` | the method you name: `'HEAD'`, `'OPTIONS'`, … |
| `@Upgrade(path?)` | the handshake of a WebSocket, see [WebSocket](/wsapp/) |

All of them come from `@moostjs/event-http`. A method can have several of them and then answers all of these routes.

::: warning `@Get` does not answer `HEAD`
A `HEAD` request to a `@Get` route gets a `404`. Where a client needs it, add `@HttpMethod('HEAD', 'path')` to the same method: the body is left out by itself.
:::

## Without a path

Leave the path out and the name of the method is the path. For the address of the controller itself, pass an empty string.

```ts
import { Get } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('orders')
export class ReportsController {
  @Get()
  overdue() {
    return [] // GET /orders/overdue
  }

  @Get('')
  all() {
    return [] // GET /orders
  }
}
```

## Parameters

A part of the path that starts with `:` is a parameter. `@Param('name')` reads one, `@Params()` reads all of them. Values are strings, already decoded: `%20` is a space. A [pipe](/moost/pipes/) turns them into numbers.

```ts
import { Get } from '@moostjs/event-http'
import { Controller, Param, Params } from 'moost'

@Controller('shipments')
export class ShipmentsController {
  // /shipments/from/oslo/to/rome
  @Get('from/:from/to/:to')
  route(@Param('from') from: string, @Param('to') to: string) {
    return { from, to }
  }

  // /shipments/on/2026-01-15: several parameters in one part, split by a hyphen
  @Get('on/:year-:month-:day')
  day(@Params() date: { year: string; month: string; day: string }) {
    return date
  }

  // /shipments/at/09h30m, but not /shipments/at/9h30m: a regular expression in brackets
  @Get('at/:hours(\\d{2})h:minutes(\\d{2})m')
  time(@Params() time: { hours: string; minutes: string }) {
    return time
  }

  // /shipments/compare/7/9: the same name twice gives an array
  @Get('compare/:id/:id')
  compare(@Param('id') ids: string[]) {
    return ids // ["7","9"]
  }

  // /shipments/late and /shipments/late/oslo: "?" makes the last parameter optional
  @Get('late/:city?')
  late(@Param('city') city?: string) {
    return city ?? 'everywhere'
  }
}
```

The query string (`?page=2`) is not part of the route: read it with [`@Query`](./request#query).

## Wildcards

`*` matches one or more characters, slashes included. `@Param('*')` gives you the matched text.

```ts
import { Get } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('files')
export class FilesController {
  // /files/2026/january/invoice.pdf
  @Get('*')
  any(@Param('*') path: string) {
    return path // 2026/january/invoice.pdf
  }

  // /files/app.js
  @Get('*.js')
  script(@Param('*') name: string) {
    return name // app
  }

  // /files/2026/drafts/invoice.pdf: two wildcards give an array
  @Get('*/drafts/*')
  drafts(@Param('*') parts: string[]) {
    return parts // ["2026","invoice.pdf"]
  }
}
```

`*` alone does not match `/files/` with nothing after it. `*?` does, and it matches `/files` too. A regular expression works here as well: `*(\\d+)`.

## Which route wins

When several routes match an address, one of them answers. The order in which you declare them rarely matters:

1. A path without parameters: `orders/latest`.
2. A path with parameters: `orders/:id`.
3. A path with an optional parameter, then one with a wildcard.

Within 2 and 3, the route with more fixed text wins: `*.js` before `*`. If that is equal too, the one declared first wins.

::: warning
A regular expression alone does not make a route win. Declare `orders/:number(\\d+)` before `orders/:id`, and `*(\\d+)` before `*`, or the general one answers. An expression that may match a slash, such as `(.+)`, is always tried after the plain parameters.
:::

Two methods with exactly the same route form a chain: the first one answers, and the next one runs only when the first throws.

## Trailing slash and letter case

`/orders` and `/orders/` are different addresses, and so are `/orders` and `/Orders`. Change it for the whole app:

```ts
import { MoostHttp } from '@moostjs/event-http'

const http = new MoostHttp({
  router: { ignoreTrailingSlash: true, ignoreCase: true },
})
```

For a single route that ends with a slash, write two slashes: on the controller `orders`, `@Get('archive//')` answers `/orders/archive/`. The other options of the router are in the [Wooks guide](https://wooks.moost.org/webapp/routing#router-options).

## Build the address of a route

`http.pathBuilders` has a function for every route, under the name of the method (or the one you give it with `@Id('…')` from `moost`):

```ts
import { MoostHttp } from '@moostjs/event-http'

export function orderUrl(http: MoostHttp, id: string) {
  return http.pathBuilders.find?.GET?.({ id }) // /orders/123
}
```

Two methods with the same name share one entry, so give each an id of its own.

## Next steps

- [Request data](./request)
- [Responses](./response)
- [Controllers](/moost/controllers): prefixes, nesting, registration
