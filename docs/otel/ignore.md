# Leave Out Spans and Metrics

Health checks and similar routes are called all the time and say little. Two decorators keep them out of your traces and metrics.

```ts
import { Get } from '@moostjs/event-http'
import { OtelIgnoreMeter, OtelIgnoreSpan } from '@moostjs/otel'
import { Controller } from 'moost'

@Controller('health')
@OtelIgnoreSpan()
@OtelIgnoreMeter()
export class HealthController {
  @Get('')
  check() {
    return { status: 'ok' }
  }
}

@Controller('orders')
export class OrdersController {
  @Get('')
  list() {
    return []
  }

  @Get('count')
  @OtelIgnoreSpan()
  count() {
    return 0
  }
}
```

| Decorator | Leaves out | Still there |
|---|---|---|
| `@OtelIgnoreSpan()` | the spans of the event | the metric |
| `@OtelIgnoreMeter()` | the metric `moost.event.duration` | the spans |

Both work on a controller and on a single method. If the controller has the decorator, you cannot turn one of its methods on again.

::: warning Only with the processors of Moost
`@OtelIgnoreSpan()` marks the span of the event with the attribute `moost.ignore: true`. `MoostBatchSpanProcessor` and `MoostSimpleSpanProcessor` drop it. With another processor it is sent.

Spans that you make yourself inside such a handler, with `withSpan()`, are not marked. They are sent, without the span above them.
:::

In a processor of your own, ask `shouldSpanBeIgnored(span)`:

```ts
import { shouldSpanBeIgnored } from '@moostjs/otel'
import type { ReadableSpan } from '@opentelemetry/sdk-trace-node'
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-node'

export class MyProcessor extends BatchSpanProcessor {
  onEnd(span: ReadableSpan) {
    if (!shouldSpanBeIgnored(span)) super.onEnd(span)
  }
}
```

To read the decorators in your own tools, `getOtelMate()` gives the [metadata](/moost/custom-decorators) with the fields `otelIgnoreSpan` and `otelIgnoreMeter`.

## Next steps

- [Spans](/otel/spans) and [Metrics](/otel/metrics): what is recorded
- [Setup](/otel/setup#processors): the processors
