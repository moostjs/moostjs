# Swagger

`@moostjs/swagger` describes your HTTP API as an [OpenAPI](https://www.openapis.org) document and shows it as a web page where people can read about each route and try it out. It reads the decorators that your controllers already have, so there is little to add.

## Set it up

The steps start from a project made in the [Quick Start](/moost/quick-start).

```bash
npm install @moostjs/swagger
```

Register `SwaggerController` like any other controller:

```ts
// src/main.ts
import { MoostHttp } from '@moostjs/event-http'
import { SwaggerController } from '@moostjs/swagger'
import { Moost } from 'moost'
import { OrdersController } from './controllers/orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(SwaggerController, OrdersController)
await app.init()
await http.listen(3000)
```

```ts
// src/controllers/orders.controller.ts
import { Get, Query } from '@moostjs/event-http'
import { Controller, Description, Label, Optional, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Label('List orders')
  @Get('')
  list(@Query('product') @Optional() product?: string) {
    return [{ id: 1, product: product ?? 'Keyboard' }]
  }

  @Label('Get an order')
  @Description('Answers 404 if there is no such order.')
  @Get(':id')
  find(@Param('id') id: number) {
    return { id, product: 'Keyboard' }
  }
}
```

Open [http://localhost:3000/api-docs](http://localhost:3000/api-docs). You see both routes with their parameters. The document itself is at `/api-docs/spec.json` and `/api-docs/spec.yaml`.

::: warning The page is public
Everybody who can reach your server can read it. If that is not what you want, [protect the page or leave it out in production](/swagger/serving-ui#protect-the-page).
:::

## What is found by itself

| In your code | In the document |
|---|---|
| `@Get('')`, `@Post('')` and so on | the routes |
| `@Param('id')`, `@Query('product')` | [parameters](/swagger/parameters) with their types. `@Optional()` makes a query parameter optional; the `?` of TypeScript does not |
| `@Body()` | the [request body](/swagger/request-body) |
| the return type of the method, if it is written and not a `Promise` | the [response](/swagger/responses) |
| `@Label()`, `@Description()` | the short and the long text of a [route](/swagger/operations) |
| `@Authenticate()` | which [login](/swagger/security) a route needs |

TypeScript interfaces are gone when the program runs, so Swagger cannot see the fields of a body or an answer. Describe them in an Atscript file, which also checks them: see [Schemas](/swagger/schemas).

## What each page covers

- [Schemas](/swagger/schemas): the fields of bodies and answers
- [Routes](/swagger/operations): texts, groups, hidden and deprecated routes
- [Parameters](/swagger/parameters): path, query and headers
- [Request body](/swagger/request-body): content types, file uploads
- [Responses](/swagger/responses): status codes, errors, headers, examples
- [Security](/swagger/security): logins and API keys
- [Serve and protect the page](/swagger/serving-ui): title, address, access
- [Export the document](/swagger/export): for client generators and CI
- [Links and callbacks](/swagger/links-callbacks): rare parts of OpenAPI
- [Reference](/swagger/configuration): all options and decorators
