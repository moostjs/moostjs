# Your Own Spans and Attributes

Moost records when an event started, how long it took and whether it failed. This page shows how to add what only your code knows: an order number, the time of a query, the trace id in a log.

All functions come from `@moostjs/otel`. Except for `withSpan()` and `useTrace()`, they work only while an event is handled.

## Measure a piece of work

`withSpan()` runs a function inside a new span:

```ts
import { withSpan } from '@moostjs/otel'
import { Injectable } from 'moost'

@Injectable()
export class OrdersService {
  find(id: string) {
    return withSpan({ name: 'load order', options: { attributes: { 'order.id': id } } }, async () => {
      return { id, product: 'Keyboard' } // stands for a database query
    })
  }
}
```

- It returns what your function returns. The span ends when the function, or its promise, is done.
- If the function throws, the span is marked as failed, and the error goes on to the caller.
- Spans that start inside belong to this one.
- `options` are the [`SpanOptions`](https://open-telemetry.github.io/opentelemetry-js/interfaces/_opentelemetry_api._opentelemetry_api.SpanOptions.html) of OpenTelemetry.
- You may pass a span that you have already started, instead of a name.
- A query builder that runs only on `await` is run once, inside the span, and you get a promise.

To add something from the result, pass a third function. Then **you** must end the span:

```ts
import { withSpan } from '@moostjs/otel'

export function loadOrders(query: () => Promise<string[]>) {
  return withSpan({ name: 'load orders' }, query, (span, error, orders) => {
    if (orders) span.setAttribute('orders.count', orders.length)
    span.end()
  })
}
```

## Add attributes to the event

```ts
import { Get } from '@moostjs/event-http'
import { useOtelContext } from '@moostjs/otel'
import { Controller, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  find(@Param('id') id: string) {
    const { customSpanAttr, customMetricAttr } = useOtelContext()
    customSpanAttr('order.id', id)
    customMetricAttr('order.kind', 'online')
    return { id }
  }
}
```

| Function | Adds the value to |
|---|---|
| `customSpanAttr(name, value)` | every span of Moost that ends **after** this call: the handler, the interceptors after it, and the span of the event |
| `customMetricAttr(name, value)` | the [metric](/otel/metrics) of the event |

- Values are strings or numbers. If you set a name twice, the last value counts.
- With the [HTTP instrumentation](/otel/http), the span of the request is not made by Moost, so it does not get these attributes. Use `useSpan()?.setAttribute()` for it.
- For metrics, use only names with few possible values. Every new value makes a new time series, so never use an id.

## The span of the event

```ts
import { useSpan } from '@moostjs/otel'

export function rememberCacheMiss(key: string) {
  useSpan()?.addEvent('cache miss', { key })
}
```

`useSpan()` gives the span of the whole event, or `undefined` if there is none. It is a normal [OpenTelemetry span](https://opentelemetry.io/docs/languages/js/instrumentation/).

## Trace id in logs

```ts
import { useOtelPropagation } from '@moostjs/otel'
import { useLogger } from 'moost'

export function logWithTrace(message: string) {
  useLogger('orders').info(message, { traceId: useOtelPropagation().traceId })
}
```

## Pass the trace to another service

Send the headers with your request, so that the other service continues the same trace:

```ts
import { useOtelContext } from '@moostjs/otel'

export function loadCustomer(id: string) {
  const { getPropagationHeaders } = useOtelContext()
  return fetch(`http://customers.internal/customers/${id}`, {
    headers: { ...getPropagationHeaders() },
  })
}
```

These are the headers `traceparent` and, if there is one, `tracestate` of the [W3C standard](https://www.w3.org/TR/trace-context/). Without a span the object is empty.

They name the span of the event as the parent. If the call should belong to the span of a `withSpan()` around it, or if you use another format of headers, let OpenTelemetry write them:

```ts
import { context, propagation } from '@opentelemetry/api'

export function currentTraceHeaders() {
  const headers: Record<string, string> = {}
  propagation.inject(context.active(), headers)
  return headers
}
```

## All functions

| Function | Gives |
|---|---|
| `useOtelContext()` | `getSpan`, `getSpanContext`, `getPropagationHeaders`, `customSpanAttr`, `customMetricAttr`, `registerSpan`, `trace` |
| `useSpan()` | the span of the event, the same as `getSpan()` |
| `useOtelPropagation()` | `traceId`, `spanId`, `traceFlags`, `traceState` and `headers` |
| `useTrace()` | the `trace` object of `@opentelemetry/api` |
| `withSpan(span, fn, after?)` | the result of `fn` |

`registerSpan(span)` replaces the span of the current event, for adapters that make their own.

## Next steps

- [Spans](/otel/spans): what Moost records by itself
- [Leave out spans and metrics](/otel/ignore)
