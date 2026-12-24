# Metrics

Moost records one metric: how long each event took. This page lists its fields and shows how to send it.

## moost.event.duration

| | |
|---|---|
| Type | histogram, in milliseconds |
| Meter | `moost-meter` |
| One value for | each HTTP request, message, command or workflow run |

Every value has these attributes:

| Attribute | Value |
|---|---|
| `route` | the route as Moost knows it, such as `/orders/:id`. Missing for an HTTP request that matches no route |
| `moost.event_type` | `http` (in lower case), `CLI`, `WF` and so on |
| `moost.is_error` | `1` if the event failed, or if the HTTP status is 400 or higher; otherwise `0` |
| `http.status_code` | only for HTTP: the status that was sent |

The real address of a request is never used, so ids and scanners do not make endless new time series.

No value is recorded for:

- methods and controllers with [`@OtelIgnoreMeter()`](/otel/ignore)
- requests that a [host app](/otel/http#inside-another-server) answers itself
- a route that you call with [`http.invoke()`](/webapp/fetch) inside a running request

Your own attributes are added with [`customMetricAttr()`](/otel/composables#add-attributes-to-the-event).

## Send metrics

```bash
npm install "@opentelemetry/sdk-metrics@^2.12.2" "@opentelemetry/exporter-metrics-otlp-http@^0.223.3"
```

Put this into a file of its own, and write `import './metrics'` as the first line of `src/telemetry.ts` from the [setup](/otel/setup):

```ts
// src/metrics.ts
import { metrics } from '@opentelemetry/api'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'

export const meterProvider = new MeterProvider({
  readers: [
    new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ url: 'http://localhost:4318/v1/metrics' }),
      exportIntervalMillis: 10_000,
    }),
  ],
})
metrics.setGlobalMeterProvider(meterProvider)
```

::: warning The order matters
Moost creates the metric when you call `enableOtelForMoost()`. If the meter provider is registered later, nothing is ever recorded, and there is no error message.
:::

Send the last values before the process ends, as you do with the [last spans](/otel/setup#do-not-lose-the-last-spans): `app.addDisposeHook(() => meterProvider.forceFlush(), { priority: 100 })`.

## Look at them in Prometheus

The names in Prometheus depend on how the metrics get there: dots become `_`, and most of them add the unit, so look for `moost_event_duration_milliseconds`. If yours does not add it, leave out `_milliseconds`.

```txt
# 95 % of the requests are faster than this, for each route
histogram_quantile(0.95,
  sum(rate(moost_event_duration_milliseconds_bucket{moost_event_type="http"}[5m])) by (le, route)
)

# share of failed requests, for each route
sum(rate(moost_event_duration_milliseconds_count{moost_event_type="http", moost_is_error="1"}[5m])) by (route)
/
sum(rate(moost_event_duration_milliseconds_count{moost_event_type="http"}[5m])) by (route)
```

With the [HTTP instrumentation](/otel/http), OpenTelemetry records `http.server.request.duration` as well. Moost adds the route to it.

## Next steps

- [Setup](/otel/setup): install and start OpenTelemetry
- [Spans](/otel/spans)
