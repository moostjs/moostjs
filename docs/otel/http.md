# HTTP Instrumentation

Moost records the trace of each request by itself. With the HTTP instrumentation of OpenTelemetry you get more:

- A request that comes from another service continues the trace of that service. Without the instrumentation, each request starts a new trace.
- Requests that **you** send with `node:http` appear in the trace. For `fetch()`, see [below](#requests-with-fetch).
- The span has the standard HTTP attributes, such as the address and the status.

## Turn it on

```bash
npm install "@opentelemetry/instrumentation@^0.223.3" "@opentelemetry/instrumentation-http@^0.223.3"
```

It must start before anything loads `node:http`. So put it into a file of its own, next to `package.json`, and load it first:

```js
// instrumentation.mjs
import { register } from 'node:module'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'

register('@opentelemetry/instrumentation/hook.mjs', import.meta.url)
registerInstrumentations({ instrumentations: [new HttpInstrumentation()] })
```

```bash
node --import ./instrumentation.mjs dist/main.js
```

`src/telemetry.ts` and `src/main.ts` stay as in the [setup](/otel/setup).

::: warning Not in your main file
The same lines in `src/main.ts` have no effect and give no error, because Moost projects are ES modules. The line with `register(…)` is needed too: without it nothing is recorded either. Newer versions of Node print a warning about `module.register()`, but it still works.
:::

## Requests with fetch

`fetch()` does not use `node:http`. It needs one more package:

```bash
npm install "@opentelemetry/instrumentation-undici@0.33"
```

Import `UndiciInstrumentation` from it in the same file, and add `new UndiciInstrumentation()` to the list of `instrumentations`. The trace then also goes on in the service that you call, without [headers of your own](/otel/composables#pass-the-trace-to-another-service).

## What changes in the trace

Moost does not add a second span for the request. It takes the one of the instrumentation, renames it to `GET /orders/:id`, and adds its own [attributes](/otel/spans#the-span-of-the-event):

```txt
GET /orders/:id
  http.request.method: GET
  url.path: /orders/7
  http.response.status_code: 200
  http.route: /orders/:id
  moost.controller: OrdersController
  moost.handler: find
  …
├─ Arguments:resolve
└─ Handler:/orders/:id
```

- The metric `http.server.request.duration` of the instrumentation gets the route as well.
- Attributes from [`customSpanAttr()`](/otel/composables#add-attributes-to-the-event) are not added to this span, because Moost did not make it. Use `useSpan()?.setAttribute()`.

## Inside another server

If Moost runs [inside Express or another server](/webapp/custom-server), or in the Vite dev server with `middleware: true`, you need nothing else. The instrumentation of the host is optional and works next to it, for Express `"@opentelemetry/instrumentation-express@0.71"`.

- Requests that the host answers itself are left alone: Moost adds no span, no name and no metric.
- If the host mounts Moost under a path (`server.use('/api', …)`), the name and `http.route` contain that path (`/api/orders/:id`) only if the instrumentation of the host reports it. Otherwise you see the route as Moost knows it: `/orders/:id`. `moost.route` and the metric always have the route of Moost.
- With the instrumentation of the host, the spans of Moost are below its middleware span.
- If the host calls a route of Moost in the same process, with `http.request()`, the call gets a span of its own below the running one. It does not rename the span of the host.
- A [Vue page rendered on the server](/webapp/ssr) belongs to the span of its request, and so do the API calls that it makes in the process. The rendering itself has no Moost metric, but its API calls do.

## Next steps

- [Pass the trace to another service](/otel/composables#pass-the-trace-to-another-service)
- [Spans](/otel/spans): all names and attributes
