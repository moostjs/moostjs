# Custom Decorators

A decorator of your own gives a name to something that you would repeat on many handlers. There are three ways to make one:

1. [Combine](#combine-decorators) decorators that exist.
2. [Write a setting](#write-and-read-a-setting) that an interceptor or a pipe reads later.
3. [Get a value](/moost/pipes/#write-a-resolver) for an argument, such as `@CurrentUser()`.

## Combine decorators

```ts
// admin-action.ts
import { HttpError } from '@moostjs/event-http'
import { useHeaders } from '@wooksjs/event-http'
import {
  ApplyDecorators,
  defineBeforeInterceptor,
  Description,
  Intercept,
  TInterceptorPriority,
} from 'moost'

const adminOnly = defineBeforeInterceptor(() => {
  if (useHeaders()['x-role'] !== 'admin') throw new HttpError(403)
}, TInterceptorPriority.GUARD)

export const AdminAction = (text: string) =>
  ApplyDecorators(Description(text), Intercept(adminOnly))
```

`@AdminAction('Removes an order')` on a handler now does both. The header is only for the example: for real roles, see [Guards](/webapp/guards).

## Write and read a setting

`getMoostMate()` gives you the object that stores the metadata. `mate.decorate(key, value)` makes a decorator that writes one entry.

```ts
// cache-for.ts
import { useResponse } from '@wooksjs/event-http'
import { defineAfterInterceptor, getMoostMate, useControllerContext } from 'moost'

interface CacheMeta {
  cacheSeconds?: number
}

const mate = getMoostMate<CacheMeta, CacheMeta>()

export const CacheFor = (seconds: number) => mate.decorate('cacheSeconds', seconds)

export const cacheHeader = defineAfterInterceptor(() => {
  const { getControllerMeta, getMethodMeta } = useControllerContext()
  const seconds =
    getMethodMeta<CacheMeta>()?.cacheSeconds ?? getControllerMeta<CacheMeta>()?.cacheSeconds
  if (seconds !== undefined) {
    useResponse().setHeader('cache-control', `public, max-age=${seconds}`)
  }
})
```

```ts
// products.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, Intercept } from 'moost'
import { cacheHeader, CacheFor } from './cache-for'

@CacheFor(60)
@Intercept(cacheHeader)
@Controller('products')
export class ProductsController {
  @Get('')
  list() {
    return ['Keyboard', 'Mouse']
  }

  @Get('categories')
  @CacheFor(3600)
  categories() {
    return ['Input']
  }
}
```

`GET /products` answers with `cache-control: public, max-age=60`, and `GET /products/categories` with `max-age=3600`.

The interceptor looks at the method first and then at the class. That is a choice of this code: Moost does not combine the two for you. To apply the interceptor to all controllers, use `app.applyGlobalInterceptors(cacheHeader)`. For a decorator on an argument that a pipe reads, see [A pipe with settings](/moost/pipes/custom#a-pipe-with-settings).

::: warning Use a name of your own
All decorators write into the same object, those of Moost and of other libraries too. Give your key a name that nobody else uses. `optional`, `label` or `handlers` would overwrite a setting of Moost.
:::

The type arguments of `getMoostMate<Class, Prop, Param>()` describe your entries on classes, on methods and properties, and on arguments. They only help TypeScript.

### More ways to write

| Call | Effect |
|---|---|
| `mate.decorate('key', value)` | sets the entry. The last decorator to run wins, and that is the one at the top |
| `mate.decorate('key', value, true)` | the entry is a list, and the value is added to it |
| `mate.decorate((meta) => ({ ...meta, key: value }))` | your function gets the metadata so far and returns the new one. Its other arguments are the level, the name of the member and the position of the argument |
| `mate.decorateClass('key', value)` | writes to the class, even if the decorator stands on a method or a property |
| `mate.decorateConditional((level) => …)` | returns another decorator for each level: `'CLASS'`, `'METHOD'`, `'PROP'` or `'PARAM'` |

## Read metadata

During an event, use [`useControllerContext()`](/moost/controller-context), as above. Pipes get the metadata [as an argument](/moost/pipes/custom#what-a-pipe-receives). Anywhere else, ask the same object:

```ts
import { getMoostMate } from 'moost'
import { ProductsController } from './products.controller'

const mate = getMoostMate<{ cacheSeconds?: number }, { cacheSeconds?: number }>()

mate.read(ProductsController)?.cacheSeconds // 60
mate.read(ProductsController, 'categories')?.cacheSeconds // 3600
mate.read(ProductsController, 'categories')?.params // one entry for each argument
```

An entry of `params` contains what the decorators of this argument wrote, and its `type`: the class, or `String`, `Number` and so on. Moost knows the type of an argument only if the method has a decorator.

A subclass gets the metadata of its base class with `@Inherit()`. See [Subclassing](/moost/subclassing).

## Ready-made decorators

These write common entries. They do nothing by themselves: what they mean depends on who reads them.

| Decorator | Read by |
|---|---|
| `@Description('…')` | the [help](/cliapp/help) of a command, [Swagger](/swagger/operations), [OpenTelemetry](/otel/) |
| `@Id('…')` | the names of [`http.pathBuilders`](/webapp/routing#build-the-address-of-a-route), the topic of [`@InjectMoostLogger()`](/moost/logging#log-without-an-event), schemas in Swagger, OpenTelemetry |
| `@Label('…')` | the title of a schema in Swagger, OpenTelemetry, messages about dependency injection |
| `@Value('…')` | the [help](/cliapp/help) of a command: an example value of an option |
| `@Optional()` | [dependency injection](/moost/di/#optional-dependencies), [validation](/validation/), Swagger |
| `@Required()` | Swagger |

::: warning `@Value()` and `@Required()` do not change what your code gets
`@Value(7)` is not a default value, and `@Required()` does not check anything. Write a default in the signature (`limit = 7`), and check arguments with [validation](/validation/).
:::

## Next steps

- [Controller context](/moost/controller-context)
- [Custom pipes](/moost/pipes/custom)
- [Guards](/webapp/guards): a decorator for roles
