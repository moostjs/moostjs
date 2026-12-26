# Validation

You describe your data in an [Atscript](https://atscript.dev/packages/typescript/what) file: a TypeScript type with rules. Moost checks every request, message or command against it before your handler runs. The same file gives you the TypeScript type, and [Swagger](/swagger/) reads its schema. It can also describe a [database table](https://db.atscript.dev/api/tables) or a [form](https://ui.atscript.dev/forms/hello-world).

## Set it up

The steps start from a project made with [`npm create moost@latest`](/moost/quick-start).

**1. Install** the packages:

```bash
npm install @atscript/moost-validator @atscript/typescript
npm install -D @atscript/core unplugin-atscript
```

`@atscript/moost-validator` also needs `@moostjs/event-http`, even if your app has no HTTP server.

**2. Add the plugin** to `vite.config.ts`, so that you can import `.as` files:

```ts
// vite.config.ts
import { moostVite } from '@moostjs/vite'
import atscript from 'unplugin-atscript/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [atscript(), moostVite({ entry: '/src/main.ts' })],
})
```

A project without Vite uses `unplugin-atscript/rolldown`, or the one for [its bundler](https://atscript.dev/packages/typescript/build-setup).

**3. Add a config file.** The editor and the `asc` command read it:

```ts
// atscript.config.ts
import { defineConfig } from '@atscript/core'
import ts from '@atscript/typescript'

export default defineConfig({
  rootDir: 'src',
  plugins: [ts()],
})
```

More: [Configuration](https://atscript.dev/packages/typescript/configuration) in the Atscript docs.

**4. Turn validation on** for the whole app:

```ts
// src/main.ts
import { coercionPipe, validationErrorTransform, validatorPipe } from '@atscript/moost-validator'
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { OrdersController } from './controllers/orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.applyGlobalPipes(coercionPipe(), validatorPipe())
app.applyGlobalInterceptors(validationErrorTransform())
app.registerControllers(OrdersController)
await app.init()
http.listen(3000)
```

- `validatorPipe()` checks each argument whose type comes from an `.as` file, and properties with a resolver too ([better use arguments](/moost/pipes/#properties-and-constructors)). Everything else passes unchecked.
- `coercionPipe()` turns strings from the path and the query into numbers and booleans first.
- `validationErrorTransform()` makes the answer a status 400. Without it, the client gets a 500. To answer in another format, [write your own](https://atscript.dev/packages/moost-validator/error-handling#your-own-form-of-the-answer).

## Validate a body

```atscript
// src/create-order.as
export interface CreateOrder {
    @expect.minLength 2
    product: string

    @expect.int
    @expect.min 1
    quantity: number

    email: string.email

    note?: string
}
```

```ts
// src/controllers/orders.controller.ts
import { Body, Post } from '@moostjs/event-http'
import { Controller } from 'moost'
import { CreateOrder } from '../create-order.as'

@Controller('orders')
export class OrdersController {
  @Post('')
  create(@Body() order: CreateOrder) {
    return { created: order.product }
  }
}
```

Run [`npx asc`](https://atscript.dev/packages/typescript/cli) to write the type declarations (`create-order.as.d.ts`) that TypeScript and your editor need. The [VS Code extension](https://atscript.dev/packages/typescript/installation#vscode-extension-recommended) does it each time you save.

::: warning Never use `import type` for these types
With `import type { CreateOrder }`, nothing is left of the type at runtime, and the body is **not checked**. There is no error message. Check that your editor does not change the import by itself.
:::

A `POST /orders` with the body `{"product":"K","quantity":0,"email":"ann@example.com"}` now answers status 400:

```json
{
  "message": "product: Expected minimum length of 2 characters, got 1 characters",
  "statusCode": 400,
  "errors": [
    {
      "path": "product",
      "message": "Expected minimum length of 2 characters, got 1 characters",
      "code": "MIN_LENGTH",
      "params": { "min": 2, "actual": 1 }
    },
    {
      "path": "quantity",
      "message": "Expected minimum 1, got 0",
      "code": "MIN",
      "params": { "min": 1, "actual": 0 }
    }
  ],
  "error": "Bad Request"
}
```

`message` is the first problem, `errors` lists them all, up to 10. Use `code` and `params` to [translate](/moost/i18n) the texts or to show your own. An entry has `custom: true` if the text comes from your `.as` file.

All rules, such as patterns, ranges and lists, are in the [annotations reference](https://atscript.dev/packages/typescript/annotations-reference).

## Validate parts of the path and the query

```atscript
// src/types.as
@expect.int
@expect.min 1
export type OrderId = number

export interface OrdersQuery {
    @expect.int
    @expect.min 1
    page?: number

    product?: string
}
```

```ts
import { Get, Query } from '@moostjs/event-http'
import { Controller, Optional, Param } from 'moost'
import { OrderId, OrdersQuery } from './types.as'

@Controller('orders')
export class OrderSearchController {
  @Get('')
  list(@Query() query: OrdersQuery) {
    return query
  }

  @Get(':id')
  find(@Param('id') id: OrderId, @Query('after') @Optional() after?: OrderId) {
    return { id, after }
  }
}
```

`GET /orders?page=2` calls `list()` with `{ page: 2 }`. `GET /orders?page=x` and `GET /orders/0` answer status 400.

- `coercionPipe()` also converts plain types: with `id: number` you get a number. But only a type from an `.as` file is checked, so `/orders/abc` would still pass `'abc'`.
- A missing value is an error, unless the argument has `@Optional()`.
- Bodies are not converted: `"2"` is not a number there. [How to change that](https://atscript.dev/packages/moost-validator/coercion-pipe#which-params-are-coerced).
- If you compile with plain `tsc`, not with a bundler, a type like `OrderId` is converted but not checked. Put it into an interface such as `OrdersQuery`.

## Validate only some handlers

Leave `applyGlobalPipes()` out, and put the decorators on a controller or a handler. `@UseValidatorPipe()` also works on one argument.

```ts
import { UseValidationErrorTransform, UseValidatorPipe } from '@atscript/moost-validator'
import { Body, Patch } from '@moostjs/event-http'
import { Controller, Param } from 'moost'
import { CreateOrder } from './create-order.as'

@UseValidationErrorTransform()
@Controller('orders')
export class OrderChangesController {
  @Patch(':id')
  @UseValidatorPipe({ partial: true }) // missing fields are allowed
  change(@Param('id') id: string, @Body() changes: CreateOrder) {
    return { id, changes }
  }
}
```

Write `changes: CreateOrder`, not `Partial<CreateOrder>`: only the plain name of a class or an `.as` type is known at runtime.

## Options

`validatorPipe(options)` and `@UseValidatorPipe(options)` take the same options:

| Option | Default | Meaning |
|---|---|---|
| `unknownProps` | `'error'` | fields that the type does not have: `'error'` refuses them, `'strip'` removes them, `'ignore'` keeps them |
| `errorLimit` | `10` | stop after this many errors |
| `partial` | `false` | `true` allows missing fields, `'deep'` in nested objects too |

::: warning A local pipe does not replace the global one
Pipes add up. With `validatorPipe()` on the whole app, `@UseValidatorPipe({ partial: true })` on a handler does not help: the global pipe still refuses a body with missing fields. Use `@ValidateWith()` there.
:::

### Other options for one argument

`@ValidateWith(options)` changes how the pipe of the app checks one argument. A handler that changes an order gets only the fields that change:

```ts
import { ValidateWith } from '@atscript/moost-validator'

@Patch(':id')
change(@Param('id') id: string, @Body() @ValidateWith({ partial: true }) changes: CreateOrder) {
  return { id, changes }
}
```

## Commands and workflows

The pipes work for every adapter. Only `validationErrorTransform()` is for HTTP, so you can leave it out:

- A [command](/cliapp/options) prints the first problem and exits with code 1.
- A [workflow](/wf/steps) step with wrong input makes `start()` or `resume()` reject with a `ValidatorError`.

## Next steps

- [Atscript quick start](https://atscript.dev/packages/typescript/quick-start) and its [annotations](https://atscript.dev/packages/typescript/annotations)
- [`@atscript/moost-validator`](https://atscript.dev/packages/moost-validator/): all exports, cleaning input before the check, your own error format
- [Compiled validators](https://atscript.dev/packages/typescript/compiled-validators): faster checks for busy servers
- [Swagger](/swagger/): show these types in your API documentation
