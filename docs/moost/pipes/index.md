# Pipes and Resolvers

A resolver gets the value of an argument from the event, for example `@Param('id')` from the path. A pipe works on that value before your handler receives it: it converts, cleans or checks it.

Values from a path or a query are strings. This pipe turns them into numbers, and refuses what is not a number:

```ts
// to-number.ts
import { HttpError } from '@moostjs/event-http'
import { definePipeFn, TPipePriority } from 'moost'

export const toNumber = definePipeFn((value) => {
  if (value === undefined) return value
  const number = Number(value)
  if (Number.isNaN(number)) throw new HttpError(400, `"${value}" is not a number`)
  return number
}, TPipePriority.TRANSFORM)
```

```ts
// orders.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, Param, Pipe } from 'moost'
import { toNumber } from './to-number'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  find(@Param('id') @Pipe(toNumber) id: number) {
    return { id, type: typeof id }
  }
}
```

`GET /orders/42` answers `{"id":42,"type":"number"}`. `GET /orders/abc` answers status 400 with the message `"abc" is not a number`, and `find()` is not called.

A pipe returns the new value, or a promise of it. It must always return something: a pipe that returns nothing sets the argument to `undefined`.

To check whole objects by their type, you do not write pipes. Use the ready-made ones on the page [Validation](/validation/).

## Apply a pipe

| Where | How | Which values |
|---|---|---|
| An argument | `@Param('id') @Pipe(toNumber) id: number` | this one |
| A handler | `@Pipe(toNumber)` on the method | all its arguments |
| A controller | `@Pipe(toNumber)` on the class | all arguments of all its handlers, its constructor arguments and properties |
| The app | `app.applyGlobalPipes(toNumber)` | the same, for every class |

To save some typing, keep the decorator in a constant:

```ts
// to-number.decorator.ts
import { Pipe } from 'moost'
import { toNumber } from './to-number'

export const ToNumber = Pipe(toNumber)
```

Now `@Param('id') @ToNumber id: number` does the same as before.

## Order of pipes

Pipes run by priority, the lowest first. `definePipeFn()` takes the priority as its second argument, and the default is `TRANSFORM`.

| `TPipePriority` | Value | Use it to |
|---|---|---|
| `BEFORE_RESOLVE` | 0 | prepare something before the value is read |
| `RESOLVE` | 1 | read the value: this is where the resolvers run |
| `AFTER_RESOLVE` | 2 | adjust the raw value |
| `BEFORE_TRANSFORM` | 3 | clean the value before it is converted |
| `TRANSFORM` | 4 | convert the value |
| `AFTER_TRANSFORM` | 5 | adjust the converted value |
| `BEFORE_VALIDATE` | 6 | prepare the check |
| `VALIDATE` | 7 | check the value, throw if it is wrong |
| `AFTER_VALIDATE` | 8 | work with a value that is known to be right |

With the same priority, the pipes of the app run first, then those of the controller, the handler and the argument. Several `@Pipe()` decorators in one place run from top to bottom.

`@Pipe(toNumber, TPipePriority.AFTER_RESOLVE)` overrides the priority in one place.

## Built-in resolvers

These work for every kind of event:

| Decorator | Value |
|---|---|
| `@Param('id')` | one parameter of the path |
| `@Params()` | all parameters of the path, as an object |
| `@Const(value)` | a fixed value |
| `@ConstFactory(fn)` | what `fn` returns, called each time; `fn` may be `async` |
| `@InjectEventLogger(topic?)` | the [logger](/moost/logging) of the event |
| `@Locale()` | the [locale](/moost/i18n) of the event |

The adapters add their own, such as `@Body()` and `@Query()` for [HTTP](/webapp/request), `@MessageData()` for [WebSocket](/wsapp/request), `@CliOption()` for the [CLI](/cliapp/options) and `@WorkflowParam()` for [workflows](/wf/steps).

An argument without a resolver is `undefined`.

## Write a resolver

`Resolve(fn, label?)` makes a decorator from a function. The function can use every [composable](/moost/#composable), and may be `async`.

```ts
// client-app.decorator.ts
import { useHeaders } from '@wooksjs/event-http'
import { Resolve } from 'moost'

export const ClientApp = () =>
  Resolve(() => useHeaders()['x-client-app'] ?? 'unknown', 'clientApp')
```

```ts
// info.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller } from 'moost'
import { ClientApp } from './client-app.decorator'

@Controller('info')
export class InfoController {
  @Get('client')
  client(@ClientApp() app: string) {
    return `Called from ${app}`
  }
}
```

The label is optional. It names the argument in the messages about dependency injection.

The function receives the same description of the argument as a pipe, see [What a pipe receives](/moost/pipes/custom#what-a-pipe-receives). To get the logged-in user this way, see [Authentication](/webapp/auth).

## Properties and constructors

Resolvers also work on the properties and constructor arguments of a class. If the value belongs to an event, the class needs the [scope](/moost/di/#scopes) `FOR_EVENT`: a new instance for each event. See the [example](/moost/controllers#keep-data-of-one-request-in-the-controller).

- `@Pipe()` and `@Query()` do not work on a property: TypeScript reports an error. Pipes of the class and of the app do run for properties.
- In a singleton, `@Param()` on a property stops `init()` with `Key "routeParams" is not set`, because there is no event yet.
- A `FOR_EVENT` controller is created **before** its guards run. Its resolvers for properties and constructor arguments also run for events that a guard then refuses. Do not put slow or sensitive work there. The arguments of a handler are resolved after the guards.
- An error in such a resolver or pipe does not reach the interceptors. So take a body that must be [validated](/validation/) as an argument of the handler: as a property, a wrong body is answered with status 500.

## When a pipe or resolver throws

For an argument of a handler, the handler is not called, and the error goes to the [error interceptors](/moost/interceptor-hooks). If none of them changes it, it becomes the answer. For HTTP, throw an `HttpError` to choose the status: any other error answers with status 500.

## Next steps

- [Custom pipes](/moost/pipes/custom): pipes with settings, with services, several in one decorator
- [Validation](/validation/): check arguments against a type
- [Interceptors](/moost/interceptors): refuse an event before its arguments are read
