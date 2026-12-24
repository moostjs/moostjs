# Spans

Reference of the spans that Moost makes, their names and attributes. The phases are those of the [event lifecycle](/moost/event-lifecycle).

## The span of the event

It covers the whole event. All other spans are below it.

| Event | Name | Example |
|---|---|---|
| HTTP request | method and route | `GET /orders/:id` |
| HTTP request without a matching route | only the method, never the address | `GET` |
| other events | kind and route | `CLI /orders/show/:id`, `WF /orders/process` |

The kind of the span is `SERVER` for HTTP requests and `INTERNAL` for everything else. A request that your code makes inside the process, with [`http.request()`](/webapp/fetch), is `INTERNAL` too, and belongs to the span that is active at that moment. With the [HTTP instrumentation](/otel/http), Moost uses the span of the instrumentation instead of making one.

| Attribute | Value |
|---|---|
| `moost.controller` | name of the class |
| `moost.handler` | name of the method |
| `moost.route` | the route, such as `/orders/:id` |
| `moost.event_type` | `http` (in lower case), `CLI`, `WF` and so on |
| `moost.handler_label`, `moost.handler_description`, `moost.handler_id` | from `@Label()`, `@Description()` and `@Id()`, if the method has them |
| `http.route` | only for HTTP: the route, with the path of a [host app](/otel/http#inside-another-server) before it if that is known |
| `moost.ignore` | `true` if the span is to be [left out](/otel/ignore); otherwise missing |

A request without a matching route has none of these.

## The spans below

| Name | Covers | Attributes |
|---|---|---|
| `Interceptors:before` | all before hooks | |
| `Interceptors:after` | all after and error hooks | |
| `Interceptor:KeyGuard` | one hook of one interceptor | `moost.interceptor.stage`: `before`, `after` or `onError` |
| `Arguments:resolve` | reading the arguments of a handler, or of a hook that has arguments ([pipes](/moost/pipes/)) | |
| `Handler:/orders/:id` | the handler itself | `moost.controller`, `moost.handler` |

A span that has nothing to do is missing: without interceptors there is no `Interceptors:before`, and without arguments no `Arguments:resolve`.

An interceptor that is a function has the name of its hook, otherwise it is shown as `Interceptor:<anonymous>`. So give the function a name:

```ts
import { defineBeforeInterceptor } from 'moost'

export const audit = defineBeforeInterceptor(function audit() {
  // appears as Interceptor:audit
})
```

## Errors

- If something throws, its span gets the status `ERROR`, and the error is recorded with it as an event named `exception`. The same happens if a handler returns an `Error`.
- The span of the event is marked too, also for an answer such as 404 or 409, unless an interceptor has solved the error.
- A 404 for an unknown address counts as an error: the span `GET` has the status `ERROR` and the text `Resource Not Found`. Keep that in mind for alarms.

## Special cases

- **Workflows.** The steps of a workflow have no span of the event of their own. Their spans are below the one of the workflow.
- **`http.invoke()`.** A route that is called [inside a running request](/webapp/fetch) keeps the span of that request. Its `Handler:` span is below the calling handler.
- **Start of the app.** It makes no span.

## Next steps

- [Your own spans and attributes](/otel/composables)
- [Metrics](/otel/metrics)
