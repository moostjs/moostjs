# Routes in the Document

By default every HTTP route appears in the document. With a few decorators you give it a text and a group, or hide it.

```ts
import { Delete, Get, Query } from '@moostjs/event-http'
import { SwaggerDeprecated, SwaggerExclude, SwaggerTag } from '@moostjs/swagger'
import { Controller, Description, Label, Param } from 'moost'

@SwaggerTag('Orders')
@Controller('orders')
export class OrdersController {
  @Label('Find orders')
  @Description('Searches the product names. Returns at most 100 orders.')
  @Get('search')
  search(@Query('q') q: string) {
    return [q]
  }

  @SwaggerTag('Admin')
  @Delete(':id')
  remove(@Param('id') id: number) {
    return { removed: id }
  }

  @SwaggerDeprecated()
  @Get('all')
  all() {
    return []
  }

  @SwaggerExclude()
  @Get('debug')
  debug() {
    return process.memoryUsage()
  }
}
```

| Decorator | Effect | On a controller |
|---|---|---|
| `@Label(text)` | the short text next to the path (`summary`) | no effect |
| `@Description(text)` | the long text (`description`), Markdown works | no effect |
| `@SwaggerDescription(text)` | the same, but only for Swagger. It wins over `@Description()` | no effect |
| `@SwaggerTag(name)` | puts the route into a group. Several are possible | adds the group to all routes |
| `@SwaggerDeprecated()` | the route is crossed out | for all routes |
| `@SwaggerExclude()` | the route is not in the document. It still works | for all routes |
| `@SwaggerOperationId(id)` | the [name of the operation](#operation-ids) | no effect |
| `@SwaggerExternalDocs(url, text?)` | a link to more documentation | no effect |

`@Label()`, `@Description()` and `@Id()` come from `moost`, because other parts of Moost use them too. The others come from `@moostjs/swagger`.

`SwaggerController` hides itself, so `/api-docs` is not in the document.

## Paths

`@Get()` without a path uses the name of the method: `list()` in `@Controller('orders')` is `/orders/list`. For `/orders` write `@Get('')`.

An `@All()` route appears as `get`, `post`, `put`, `patch` and `delete`, because OpenAPI has no "any method". Methods that have a route of their own on the same path keep their own description. `@Upgrade()` routes (WebSocket) are left out, because OpenAPI cannot describe them.

## Groups

A route without a group appears under `default`. Groups are listed in the order in which they are found. To choose the order, or to describe a group, list them in the option [`tags`](/swagger/configuration#document):

```ts
import { SwaggerController } from '@moostjs/swagger'

export const swagger = new SwaggerController({
  tags: [
    { name: 'Orders', description: 'Create and find orders' },
    { name: 'Admin', externalDocs: { url: 'https://example.com/admin' } },
  ],
})
```

Your list comes first, and all other groups follow. How to hand this object to the app is shown in [Serve and protect the page](/swagger/serving-ui#title-version-and-other-options).

## Operation ids

Client generators make function names from the `operationId`. The first of these counts:

1. `@SwaggerOperationId('listOrders')`
2. `@Id('listOrders')` from `moost`
3. a generated name: the HTTP method and the path, with `_` for all other characters. `GET /orders` is `GET__orders`, and `GET /orders/{id}` is `GET__orders___id__`

An id is unique in the document. If the same id appears again, for example because a controller is registered twice or a route uses `@All()`, the first route keeps it and the others get the generated name.

## Your own decorators

You can combine several decorators into one. `getSwaggerMate()` gives access to the place where they store their data:

```ts
import { getSwaggerMate, SwaggerDeprecated, SwaggerTag } from '@moostjs/swagger'

/** The same as @SwaggerTag('Admin') and @SwaggerDeprecated() */
export const OldAdminRoute = () =>
  getSwaggerMate().apply(SwaggerTag('Admin'), SwaggerDeprecated())
```

More about this in [Custom decorators](/moost/custom-decorators).

## Next steps

- [Parameters](/swagger/parameters) and [Responses](/swagger/responses)
- [Security](/swagger/security): mark public routes
