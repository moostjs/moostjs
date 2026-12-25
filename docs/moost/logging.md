# Logging

`useLogger()` gives you the logger of the current event. You can call it in a handler, a service, a pipe or an interceptor. The text you pass is the topic: it tells where a message comes from.

```ts
// orders.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller, Param, useLogger } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  find(@Param('id') id: string) {
    const logger = useLogger('orders')
    logger.info(`Reading order ${id}`)
    return { id }
  }
}
```

```text
2026-12-24 17:18:16 orders › Reading order 42
```

As an argument of a handler, `@InjectEventLogger('orders') logger: Logger` gives the same logger. The type `Logger` comes from `moost`.

## Levels

A logger has a method for each level, from the most to the least important:

| Method | `fatal` | `error` | `warn` | `log` | `info` | `debug` | `trace` |
|---|---|---|---|---|---|---|---|
| Level | 0 | 1 | 2 | 3 | 4 | 5 | 6 |

The setting `level` is the last one that is written. The default is `4`, so you see everything except `debug` and `trace`.

## Change the level or the output

Create a logger and pass it to the app **and** to the adapter:

```ts
// main.ts
import { MoostHttp } from '@moostjs/event-http'
import { createLogger, Moost } from 'moost'
import { OrdersController } from './orders.controller'

const logger = createLogger({ level: 2 }) // only fatal, error and warn

const app = new Moost({ logger })
const http = app.adapter(new MoostHttp({ logger }))
app.registerControllers(OrdersController)
await app.init()
http.listen(3000)
```

::: warning There are two loggers
Moost and each adapter have a logger of their own. If you set only one of them, the other still writes to the console with its defaults.

| Set on | Is used for |
|---|---|
| `new Moost({ logger })` | the start of the app, the list of routes, dependency injection, `app.getLogger()`, `@InjectMoostLogger()`, [background work](/moost/background-work) |
| the adapter | everything during an event: `useLogger()`, `@InjectEventLogger()`, errors that no code has handled |

With several adapters, `useLogger()` uses the logger of the one that you attach first. So give the same logger to all of them.
:::

The other adapters take it here:

| Adapter | Option |
|---|---|
| WebSocket | `new MoostWs({ httpApp: http, wooksWs: { logger } })` |
| CLI | `new MoostCli({ wooksCli: { logger } })` |
| Workflows | `new MoostWf({ logger })` |

### Options of `createLogger()`

| Option | Default | Meaning |
|---|---|---|
| `level` | `4` | the last level that is written |
| `transports` | the console, with colours | functions that receive each message and write it somewhere |
| `mapper` | – | changes a message before the transports get it |
| `levels` | the seven above | the same names in another order; the position in the list is the level. It does not add methods |
| `persistLevel` | – | also keep messages up to this level in memory; read them with `logger.getMessages()`, remove them with `logger.clear()` |

### Write JSON

A transport gets the topic, the level, the time and all values you have logged. Here each message becomes one line of JSON, as most log services expect:

```ts
// json-logger.ts
import { stripVTControlCharacters } from 'node:util'
import { createLogger } from 'moost'

const plain = (_key: string, value: unknown) =>
  typeof value === 'string' ? stripVTControlCharacters(value) : value

export const logger = createLogger({
  transports: [(message) => console.log(JSON.stringify(message, plain))],
})
```

```json
{"topic":"orders","level":4,"type":"info","messages":["Reading order 42"],"timestamp":"2026-12-24T17:18:16.687Z"}
```

`plain` removes the colours that Moost uses in its own messages, such as the list of routes. If you log an `Error` with a stack, the lines of the stack are in `stack`, not in `messages`.

To keep the console as well, add `loggerConsoleTransport` from `moost` to the list.

### Use another logger

`logger` can be any object with the methods `error`, `warn`, `log`, `info`, `debug` and `trace`, such as `console`. Topics work only with the logger from `createLogger()`. With another one, the messages arrive without them.

## Log without an event

In code that runs at startup or in the background, use the logger of the app:

```ts
import { Injectable, InjectMoostLogger, type TConsoleBase } from 'moost'

@Injectable()
export class StockService {
  constructor(@InjectMoostLogger('stock') private logger: TConsoleBase) {
    this.logger.info('Stock is ready')
  }
}
```

Without a topic, `@InjectMoostLogger()` takes the one from `@LoggerTopic('stock')` on the class, or else the text of [`@Id()`](/moost/custom-decorators#ready-made-decorators). Where you have the app at hand, call `app.getLogger('stock')`. A logger from `createLogger()` gives you one with a topic through `logger.createTopic('stock')`.

::: warning `@InjectEventLogger()` in a singleton
In the constructor or on a property of a singleton, there is no event yet, so you get the logger of the app and keep it. For messages about an event, call `useLogger()` in the method.
:::

## Messages of Moost

At the start, Moost logs each route and each singleton it creates. To change what it says about dependency injection:

```ts
import { setInfactLoggingOptions } from 'moost'

setInfactLoggingOptions({ newInstance: false })
```

| Option | Default | Meaning |
|---|---|---|
| `newInstance` | `'SINGLETON'` | log new instances: `'SINGLETON'`, `'FOR_EVENT'`, or `false` for none |
| `warn` | `true` | log warnings |
| `error` | `true` | log which class could not be created, and why |

The setting is for the whole process. `new MoostCli()` turns all three off, so that a command prints only its own output. If a class cannot be created, you then see the error, but not which class it was: set `new MoostCli({ debug: true })` to find out.

## Next steps

- [After and error hooks](/moost/interceptor-hooks#log-what-really-happened): log every request
- [OpenTelemetry](/otel/): traces and metrics
- [Logging in Wooks](https://wooks.moost.org/wooks/advanced/logging): what the HTTP server logs itself
