# Custom Pipes

[Pipes and resolvers](/moost/pipes/) shows how to write a simple pipe. This page is for pipes that need settings, a service, or a decorator of their own.

## A pipe with settings

You apply one pipe to a whole controller, and a decorator on each argument says what to do with it. The decorator writes the setting into the metadata of the argument, and the pipe reads it.

```ts
// text-case.ts
import { definePipeFn, getMoostMate, TPipePriority } from 'moost'

interface TextCaseMeta {
  textCase?: 'upper' | 'lower'
}

const mate = getMoostMate<TextCaseMeta, TextCaseMeta, TextCaseMeta>()

export const Uppercase = () => mate.decorate('textCase', 'upper')
export const Lowercase = () => mate.decorate('textCase', 'lower')

export const textCasePipe = definePipeFn<TextCaseMeta>((value, metas) => {
  if (typeof value !== 'string') return value
  const textCase =
    metas.targetMeta?.textCase ?? metas.methodMeta?.textCase ?? metas.classMeta?.textCase
  if (textCase === 'upper') return value.toUpperCase()
  if (textCase === 'lower') return value.toLowerCase()
  return value
}, TPipePriority.TRANSFORM)
```

```ts
// products.controller.ts
import { Get, Query } from '@moostjs/event-http'
import { Controller, Param, Pipe } from 'moost'
import { Lowercase, textCasePipe, Uppercase } from './text-case'

@Pipe(textCasePipe)
@Controller('products')
export class ProductsController {
  @Get(':sku')
  find(@Uppercase() @Param('sku') sku: string, @Lowercase() @Query('lang') lang: string) {
    return { sku, lang }
  }
}
```

`GET /products/kb-101?lang=EN` answers `{"sku":"KB-101","lang":"en"}`.

The pipe looks at the argument first, then at the method, then at the class. So `@Uppercase()` on the method works for all its arguments that have no decorator of their own.

All decorators share one metadata object, so give your key [a name that nobody else uses](/moost/custom-decorators#write-and-read-a-setting).

## What a pipe receives

A pipe is called as `(value, metas, level)`:

- `value` is what the pipe before it returned.
- `level` is `'PARAM'` for an argument, `'PROP'` for a property.
- `metas` describes the target:

| Field | Handler argument | Constructor argument | Property |
|---|---|---|---|
| `targetMeta` | metadata of the argument | metadata of the argument | metadata of the property |
| `targetMeta.type` | its class: `Number`, `String`, your own | same | same |
| `targetMeta.paramSource` | where it came from: `'ROUTE'`, `'QUERY'`, `'QUERY_ITEM'`, `'BODY'` | same | same |
| `targetMeta.paramName` | the name in `@Param('id')`: `'id'` | same | same |
| `targetMeta.validated` | `true` when its decorator has checked the value already: a pipe that validates leaves it alone | same | same |
| `classMeta` | metadata of the controller | metadata of the class | metadata of the class |
| `methodMeta` | metadata of the handler | – | – |
| `type` | the controller class | the class | the class |
| `key` | the name of the **method** | `'constructor'` | the name of the property |
| `index` | position of the argument | position of the argument | – |
| `instance` | – | – | the object being created |
| `instantiate(Class)` | gives you a service | same | same |

`paramSource` is set by `@Param()`, `@Params()`, `@Query()` and `@Body()` only.

To reach the controller itself in a pipe for a handler argument, call `useControllerContext().getController()`.

## Use a service in a pipe

`metas.instantiate()` gives you an instance from [dependency injection](/moost/di/). It returns a promise, so make the pipe `async`:

```ts
import { definePipeFn, Injectable, TPipePriority } from 'moost'

@Injectable()
class SkuService {
  private replaced: Record<string, string> = { 'KB-100': 'KB-101' }

  current(sku: string) {
    return this.replaced[sku] ?? sku
  }
}

export const currentSku = definePipeFn(async (value, metas) => {
  const skus = await metas.instantiate(SkuService)
  return typeof value === 'string' ? skus.current(value) : value
}, TPipePriority.AFTER_TRANSFORM)
```

## Several pipes in one decorator

`ApplyDecorators()` combines any decorators into one:

```ts
import { HttpError } from '@moostjs/event-http'
import { ApplyDecorators, definePipeFn, Pipe, TPipePriority } from 'moost'
import { toNumber } from './to-number'

const positive = definePipeFn((value, metas) => {
  if (typeof value === 'number' && value <= 0) {
    throw new HttpError(400, `${metas.targetMeta?.paramName} must be positive`)
  }
  return value
}, TPipePriority.VALIDATE)

export const PositiveNumber = ApplyDecorators(Pipe(toNumber), Pipe(positive))
```

With `@Param('id') @PositiveNumber id: number`, a request with the id `0` answers status 400 and `id must be positive`. The pipe `toNumber` is the one from [Pipes and resolvers](/moost/pipes/).

## Pipes for one kind of event

A pipe of the app runs for every adapter. To limit it, look at the handler:

```ts
import { definePipeFn } from 'moost'

export const trimHttp = definePipeFn((value, metas) => {
  const isHttp = metas.methodMeta?.handlers?.some((handler) => handler.type === 'HTTP')
  return isHttp && typeof value === 'string' ? value.trim() : value
})
```

## Next steps

- [Validation](/validation/): the ready-made pipes for checking and converting
- [Custom decorators](/moost/custom-decorators): write and read your own metadata
