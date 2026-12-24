# Set Up OpenTelemetry

You connect your app to a tracing backend: a program that stores traces and shows them, such as Jaeger or Grafana Tempo. After that, each event sends its trace there. Without a backend you can [print the spans in the terminal](#see-the-spans-in-the-terminal).

## Install

```bash
npm install @moostjs/otel "@opentelemetry/api@1.9" "@opentelemetry/sdk-trace-node@^2.12.2" "@opentelemetry/exporter-trace-otlp-http@^0.223.3"
```

Keep the version numbers. `@moostjs/otel` works with version 2 of the OpenTelemetry SDK, and without the numbers npm mixes it with packages of version 3 and stops with an error. Add other packages with the same ranges: `^2.12.2` for those that start with `sdk-`, `^0.223.3` for exporters and for `instrumentation-http`. Other instrumentations count in their own way: see [HTTP instrumentation](/otel/http).

`@moostjs/otel` also needs `@moostjs/event-http`, even if your app has only commands or workflows. Without it, the import fails.

## Start telemetry before the app

```ts
// src/telemetry.ts
import { enableOtelForMoost, MoostBatchSpanProcessor } from '@moostjs/otel'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node'

const provider = new NodeTracerProvider({
  spanProcessors: [
    new MoostBatchSpanProcessor(new OTLPTraceExporter({ url: 'http://localhost:4318/v1/traces' })),
  ],
})
provider.register()
enableOtelForMoost()

export const flushTelemetry = () => provider.forceFlush()
```

```ts
// src/main.ts
import { flushTelemetry } from './telemetry'
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { OrdersController } from './controllers/orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(OrdersController)
app.addDisposeHook(flushTelemetry, { priority: 100 })
await app.init()
await http.listen(3000)
app.disposeOnSignals()
```

To try it on your own computer, start Jaeger with Docker, send a request to your app, and open [http://localhost:16686](http://localhost:16686):

```bash
docker run --rm -p 4318:4318 -p 16686:16686 jaegertracing/jaeger
```

The **provider** makes the spans, the **processor** collects them, and the **exporter** sends them to the backend.

`enableOtelForMoost()` is the only step that belongs to Moost. Everything else is the normal setup of OpenTelemetry, and you can replace it with your own: other exporters, sampling, the name of your service. See the [OpenTelemetry documentation](https://opentelemetry.io/docs/languages/js/).

If you also want [metrics](/otel/metrics#send-metrics), register the provider for metrics **before** you call `enableOtelForMoost()`. Otherwise no metric is ever recorded, and there is no error message.

## Do not lose the last spans

Spans are collected and sent in groups, by default every 5 seconds. What has not been sent when the process ends is lost. `provider.forceFlush()` sends the rest.

Do not use `provider.shutdown()` in a dispose hook: the Vite dev server runs these hooks at every reload, and after the first one no span would be sent any more.

- **A server:** the dispose hook above does it. `app.disposeOnSignals()` runs it when the process gets `SIGTERM` or `SIGINT`. More in [Shutdown](/moost/app-dispose).
- **A command-line app:** see below. Without it, a command sends no spans at all, because it ends before the first group is sent.

### In a command-line app

```ts
// src/cli.ts
import { flushTelemetry } from './telemetry'
import { CliApp } from '@moostjs/event-cli'
import { defineErrorInterceptor, TInterceptorPriority } from 'moost'
import { OrdersCommands } from './orders.commands'

process.once('beforeExit', flushTelemetry)

const printError = defineErrorInterceptor((error, reply) => {
  console.error(error.message)
  process.exitCode = 1
  reply(null)
}, TInterceptorPriority.BEFORE_ALL)

const app = new CliApp()
app.applyGlobalInterceptors(printError)
app.controllers(OrdersCommands).useHelp({ name: 'my-cli' }).start()
```

`beforeExit` comes when the command is done and nothing else is left to do. The interceptor is needed for commands that fail: by default Moost ends the process at once after an error, and the spans are lost. Because it replies, only the `Handler:` span is marked as failed, not the span of the command. The same is true if you call `process.exit()` yourself.

## Name your service

Without a name, your app appears as `unknown_service:node` or similar. Install `"@opentelemetry/resources@^2.12.2"` and pass a name to the provider:

```ts
import { resourceFromAttributes } from '@opentelemetry/resources'
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node'

export const provider = new NodeTracerProvider({
  resource: resourceFromAttributes({ 'service.name': 'orders' }),
  spanProcessors: [], // as above
})
```

## See the spans in the terminal

For a first look you need no backend. Print the spans:

```ts
// src/telemetry.ts
import { enableOtelForMoost, MoostSimpleSpanProcessor } from '@moostjs/otel'
import { ConsoleSpanExporter, NodeTracerProvider } from '@opentelemetry/sdk-trace-node'

const provider = new NodeTracerProvider({
  spanProcessors: [new MoostSimpleSpanProcessor(new ConsoleSpanExporter())],
})
provider.register()
enableOtelForMoost()

export const flushTelemetry = () => provider.forceFlush()
```

## Processors

| Processor | Sends | Use it |
|---|---|---|
| `MoostBatchSpanProcessor(exporter, options?)` | groups of spans | in production |
| `MoostSimpleSpanProcessor(exporter)` | each span at once | while you develop |

They take the same arguments as `BatchSpanProcessor` and `SimpleSpanProcessor` of OpenTelemetry, for example `maxQueueSize`, `maxExportBatchSize` and `scheduledDelayMillis`. The only difference is that they drop the spans of [`@OtelIgnoreSpan()`](/otel/ignore). With the processors of OpenTelemetry these spans are sent.

## Next steps

- [HTTP instrumentation](/otel/http): join the traces of the callers of your server
- [Your own spans and attributes](/otel/composables)
- [Leave out spans and metrics](/otel/ignore): health checks and the like
