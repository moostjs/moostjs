# OpenTelemetry

`@moostjs/otel` shows what your app did for each request, command or workflow, and how long every part took. It uses [OpenTelemetry](https://opentelemetry.io), the common standard for such data, so you can look at the result in Jaeger, Grafana, or any other tool that understands it.

You do not change your handlers. This is the trace of one `GET /orders/7`. The route has a [guard](/webapp/guards), the class `KeyGuard`:

```txt
GET /orders/:id
├─ Interceptors:before
│  └─ Interceptor:KeyGuard
│     └─ Arguments:resolve
├─ Arguments:resolve
├─ Handler:/orders/:id
└─ Interceptors:after
   └─ Interceptor:KeyGuard
```

Each line is a **span**: a piece of work with a start, an end and some facts about it, here the names of the controller and the method. All spans of one event form a **trace**.

For each event you also get a **metric**: its duration, with the route and whether it failed.

## Start here

[Set up OpenTelemetry](/otel/setup) installs the packages and sends the first trace.

## What each page covers

- [Setup](/otel/setup): install, start, do not lose the last spans
- [HTTP instrumentation](/otel/http): traces across several services, Express
- [Your own spans and attributes](/otel/composables): measure a query, add an order number, pass the trace on
- [Leave out spans and metrics](/otel/ignore): health checks
- [Spans](/otel/spans): reference of all spans and attributes
- [Metrics](/otel/metrics): the metric, how to send it, queries
