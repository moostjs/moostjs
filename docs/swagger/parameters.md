# Parameters

Path and query parameters are found by themselves. Headers, lists and special descriptions need one decorator.

```ts
import { Get, Query } from '@moostjs/event-http'
import { Controller, Description, Optional, Param } from 'moost'

@Controller('customers/:customerId/orders')
export class CustomerOrdersController {
  @Get('')
  list(
    @Param('customerId') customerId: string,
    @Description('Page number, starts with 1') @Query('page') @Optional() page?: number,
    @Query('product') @Optional() product?: string,
  ) {
    return { customerId, page, product }
  }
}
```

| Decorator | In the document | Required |
|---|---|---|
| `@Param('customerId')` | path parameter | always, OpenAPI allows nothing else |
| `@Query('page')` | query parameter | yes, unless the argument has `@Optional()` |

The type of the argument gives the schema: `string`, `number`, `boolean`, or a [type with a schema](/swagger/schemas). This only describes the parameter: an argument with the type `number` still gets the text from the address, unless a [pipe converts it](/validation/#validate-parts-of-the-path-and-the-query).

::: warning The question mark is not enough
`page?: number` alone is still documented as required, because TypeScript does not tell Moost about the `?`. Add `@Optional()` from `moost`.
:::

## The whole query as one type

If one argument takes the whole query, each field of its type becomes a parameter:

```atscript
// src/orders-query.as
export interface OrdersQuery {
    @meta.description "Page number, starts with 1"
    page?: number

    product: string

    status?: 'open' | 'paid'
}
```

```ts
import { Get, Query } from '@moostjs/event-http'
import { Controller } from 'moost'
import { OrdersQuery } from './orders-query.as'

@Controller('orders')
export class OrdersController {
  @Get('')
  list(@Query() query: OrdersQuery) {
    return query
  }
}
```

- A parameter is required if the field is required in the type. With `@Optional()` on the argument, none is.
- Only simple fields appear: texts, numbers, booleans, fixed values, and lists of these. A nested object, or a mix such as `string | number`, is left out without a message. Describe it with `@SwaggerParam()`.

## Describe a parameter yourself

`@SwaggerParam()` adds a parameter that Swagger cannot find, such as a header:

```ts
import { Get, Header, Query } from '@moostjs/event-http'
import { SwaggerParam } from '@moostjs/swagger'
import { Controller, Optional } from 'moost'

@Controller('orders')
export class OrdersController {
  @SwaggerParam({
    name: 'X-Tenant',
    in: 'header',
    description: 'The tenant whose orders you want',
    required: true,
    type: String,
  })
  @SwaggerParam({
    name: 'tag',
    in: 'query',
    description: 'Can be given several times',
    type: { type: 'array', items: { type: 'string' } },
  })
  @Get('')
  list(@Header('x-tenant') tenant: string, @Query('tag') @Optional() tags?: string[]) {
    return { tenant, tags }
  }
}
```

- **Headers** never appear by themselves, not even with `@Header()`.
- **Lists.** From `tags: string[]` Swagger sees only "a list", not of what, and documents a text. Give the type as above. It means `?tag=a&tag=b`, the default of OpenAPI for lists.
- If the handler already takes the parameter, there is still only one entry. What you write in `@SwaggerParam()` wins, and the rest comes from the handler. Here `tag` is optional because of `@Optional()`.

| Field | Meaning |
|---|---|
| `name` | name of the parameter |
| `in` | `'query'`, `'header'` or `'path'` |
| `description` | text for the reader |
| `required` | default `false`, or what the handler says |
| `type` | [a type or a schema](/swagger/schemas#all-accepted-types), default a text |

`'cookie'` is not possible as a place. A cookie that signs the user in belongs to [Security](/swagger/security). On a controller, `@SwaggerParam()` adds the parameter to all routes.

## Next steps

- [Request data](/webapp/request): all decorators that read a request
- [Validation](/validation/): refuse wrong values
