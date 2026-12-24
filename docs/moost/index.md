# Core Concepts

These are the words the rest of the documentation uses. Each has its own page with the details.

## App

The app is an instance of `Moost`. It holds the adapters, the controllers, and the pipes and interceptors that apply everywhere. `await app.init()` creates the controllers and registers their handlers, so call it after you have added everything. See [Startup](/moost/app-init).

## Event

An event is anything your app reacts to: an HTTP request, a WebSocket message, a command, a workflow step. Every event has a context of its own, which stays available in all code that runs for this event. Two requests at the same time never see each other's data.

## Adapter

An adapter connects one kind of event to the app: `MoostHttp`, `MoostWs`, `MoostCli` or `MoostWf`. You register a controller once, and each adapter takes the handlers it understands. So one class can answer a request and a command:

```ts
// main.ts
import { Cli, MoostCli } from '@moostjs/event-cli'
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'

@Controller('orders')
class OrdersController {
  @Get('count') // GET /orders/count
  @Cli('count') // node main.js orders count
  count() {
    return 'There are 12 orders'
  }
}

const app = new Moost()
app.registerControllers(OrdersController)

if (process.argv.length > 2) app.adapter(new MoostCli())
else app.adapter(new MoostHttp()).listen(3000)

await app.init()
```

One app can also have several adapters at the same time, for example [HTTP and WebSocket](/wsapp/integration) or [HTTP and workflows](/wf/http).

`app.adapter()` returns the adapter, not the app. You cannot chain a second `.adapter()` call to it.

Start here: [HTTP](/webapp/), [WebSocket](/wsapp/), [CLI](/cliapp/), [workflows](/wf/). For other sources of events, such as a job queue, write a [custom adapter](/moost/custom-adapters).

## Controller

A controller is a class with `@Controller(prefix)` that groups handlers under one path. Controllers can import other controllers, and the paths add up. See [Controllers](/moost/controllers).

## Handler

A handler is a method that answers an event. Its decorator says which: `@Get('orders/:id')`, `@Message('chat')`, `@Cli('import/:file')`. What the method returns is the answer. What it throws becomes an error answer.

## Composable

A composable is a function that reads or changes the current event, such as `useRequest()`, `useCookies()` or `useLogger()`. You call it inside a handler, a service, a pipe or an interceptor, and pass nothing. Composables come from [Wooks](https://wooks.moost.org/wooks/what). Install the package they are in, for HTTP `npm install @wooksjs/event-http`.

## Resolver and pipe

A resolver gets the value of an argument: `@Param('id')`, `@Body()`, or [one you write](/moost/pipes/#write-a-resolver). A pipe then works on that value before the handler sees it: it converts, cleans or checks it. See [Pipes and resolvers](/moost/pipes/).

## Interceptor

An interceptor runs code before the handler, after it, or when something throws. An access check that runs first and can refuse the event is called a guard. You apply an interceptor to a handler, a controller or the whole app. See [Interceptors](/moost/interceptors).

## Dependency injection and scope

You name a class in a constructor, and Moost creates it and passes it in. The class needs `@Injectable()`; controllers have it already. Its scope says how long an instance lives: a `SINGLETON` (the default) as long as the app, `FOR_EVENT` as long as one event. See [Dependency injection](/moost/di/).

## Decorator and metadata

Moost decorators only write down facts about a class, a method or a parameter. These facts are the metadata. `app.init()` reads them and sets everything up. You can add [your own decorators](/moost/custom-decorators) and read what they wrote in a pipe or an interceptor.

The order in which all this runs for one event is on the page [Event lifecycle](/moost/event-lifecycle).
