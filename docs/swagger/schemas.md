# Schemas

A schema tells which fields a body or an answer has. This page shows how to get schemas from your types.

## Use Atscript types

An [Atscript](https://atscript.dev/packages/typescript/what) file describes a type once: for TypeScript, for [validation](/validation/) and for Swagger. If you have not used it yet, follow the [setup steps](/validation/#set-it-up) first. Then turn schemas on in the config file. They are off by default:

```ts
// atscript.config.ts
import { defineConfig } from '@atscript/core'
import ts from '@atscript/typescript'

export default defineConfig({
  rootDir: 'src',
  plugins: [ts({ jsonSchema: 'bundle' })],
})
```

::: warning Without this option, bodies are missing
If `jsonSchema` is off, the request body disappears from the document, and answers have no type. The terminal shows one warning that starts with `[moost-swagger] toJsonSchema()`.
:::

`'bundle'` prepares the schemas when you build, `'lazy'` when they are first needed. See the [Atscript options](https://atscript.dev/packages/typescript/plugin-options#jsonschema).

```atscript
// src/order.as
@meta.description "What a client sends to order something"
export interface CreateOrder {
    @meta.label "Product name"
    @expect.minLength 2
    product: string

    @expect.int
    @expect.min 1
    quantity: number

    email?: string.email
}

export interface Order {
    id: number
    product: string
    quantity: number
}
```

```ts
// src/controllers/orders.controller.ts
import { Body, Get, Post } from '@moostjs/event-http'
import { SwaggerResponse } from '@moostjs/swagger'
import { Controller, Param } from 'moost'
import { CreateOrder, Order } from '../order.as'

@Controller('orders')
export class OrdersController {
  @Post('')
  create(@Body() order: CreateOrder): Order {
    return { id: 2, product: order.product, quantity: order.quantity }
  }

  @Get('')
  @SwaggerResponse([Order])
  async list() {
    return [{ id: 1, product: 'Keyboard', quantity: 2 }]
  }

  @Get(':id')
  @SwaggerResponse(Order)
  async find(@Param('id') id: number) {
    return { id, product: 'Keyboard', quantity: 2 }
  }
}
```

Each type becomes one entry under `components.schemas`, however often you use it:

```json
{
  "CreateOrder": {
    "type": "object",
    "properties": {
      "product": { "type": "string", "minLength": 2, "title": "Product name" },
      "quantity": { "type": "integer", "minimum": 1 },
      "email": { "type": "string", "nullable": true, "pattern": "…" }
    },
    "required": ["product", "quantity"],
    "description": "What a client sends to order something"
  }
}
```

Labels become `title`, descriptions `description`, and rules such as `@expect.min` become `minimum`.

Import the types with `import { … }`, not `import type { … }`: otherwise nothing is left of them when the program runs.

## Lists

`[Order]` means "a list of `Order`". It works everywhere a type is expected: in `@SwaggerResponse()`, `@SwaggerRequestBody()` and `@SwaggerParam()`.

## Without Atscript

You can write a [JSON Schema](https://json-schema.org) by hand, wherever a type is expected:

```ts
import { Get } from '@moostjs/event-http'
import { SwaggerResponse } from '@moostjs/swagger'
import { Controller } from 'moost'

@Controller('stats')
export class StatsController {
  @Get('orders')
  @SwaggerResponse({
    type: 'object',
    properties: { count: { type: 'integer' } },
    required: ['count'],
  })
  orders() {
    return { count: 3 }
  }
}
```

A class works too, if it has a static method `toJsonSchema()`. It then gets a name in the document, like an Atscript type:

```ts
import { Description, Label } from 'moost'

@Label('Money')
@Description('An amount in one currency')
export class Money {
  static toJsonSchema() {
    return {
      type: 'object',
      properties: { amount: { type: 'number' }, currency: { type: 'string' } },
      required: ['amount', 'currency'],
    }
  }
}
```

`@Label()` becomes the `title` and `@Description()` the `description`, unless the schema has them already. A class without this method has no schema.

## All accepted types

| You give | Schema |
|---|---|
| Atscript type, or a class with `static toJsonSchema()` | an entry in `components.schemas` |
| `[Type]` | a list of it |
| `String`, `Number`, `Boolean` | `string`, `number`, `boolean` |
| `BigInt` | `integer` |
| `Date` | `string` with the format `date-time` |
| `Array`, `Object` | `array`, `object`, without any details |
| an object such as `{ type: 'string' }` | used as it is |
| a function without arguments, `() => Order` | the type that it returns |

Use the function when two files import each other and the class is not ready yet. It is called when the document is built.

## Types with the same name

Two different types with the name `Address` become `Address` and `Address_1`. Types inside other types get entries of their own as well. If two types contain the same inner type, they share its entry.

## One of several types

An Atscript union of interfaces with a common field becomes `oneOf` with a `discriminator`:

```atscript
// src/payment.as
export interface CardPayment {
    method: 'card'
    cardNumber: string
}

export interface InvoicePayment {
    method: 'invoice'
    email: string.email
}

export type Payment = CardPayment | InvoicePayment
```

`CardPayment`, `InvoicePayment` and `Payment` each get an entry. In OpenAPI 3.0, `method` is an `enum` with one value. In [version 3.1](/swagger/configuration#openapi-version) it is a `const`.

## Examples for a type

An example is shown with the schema of the type, wherever it is used. If there are several, the first of these counts:

1. the field `example` in the schema itself
2. `@SwaggerExample(value)` on a class
3. the result of a static method `toExampleData()`

Atscript writes `toExampleData()` for you if you add `exampleData: true` to the options in the config file, next to `jsonSchema`. The values come from your annotations:

```atscript
// src/customer.as
export interface Customer {
    @meta.example "Ann"
    name: string

    @meta.example "ann@example.com"
    email: string.email
}
```

With this option **every** type gets an example. Fields without `@meta.example` are filled with empty values such as `""`, which can break your own rules, so annotate all of them. See [`exampleData`](https://atscript.dev/packages/typescript/plugin-options#exampledata).

For an example of one answer only, use [`@SwaggerResponse()`](/swagger/responses#examples).

## Next steps

- [Responses](/swagger/responses): errors, status codes, examples
- [Atscript and JSON Schema](https://atscript.dev/packages/typescript/json-schema)
