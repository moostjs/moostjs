# What is Moost

Moost is a TypeScript framework for server-side apps. You write classes with decorators, and Moost calls their methods when something happens: an HTTP request, a WebSocket message, a command in the terminal, a step of a workflow, or a call of an AI assistant.

## A complete app

```ts
// main.ts
import { Get, HttpError, MoostHttp } from '@moostjs/event-http'
import { Controller, Injectable, Moost, Param } from 'moost'

@Injectable()
class OrdersService {
  private orders = [{ id: '1', product: 'Keyboard' }]

  find(id: string) {
    return this.orders.find((order) => order.id === id)
  }
}

@Controller('orders')
class OrdersController {
  constructor(private orders: OrdersService) {}

  @Get(':id')
  getOrder(@Param('id') id: string) {
    const order = this.orders.find(id)
    if (!order) throw new HttpError(404, `Order ${id} not found`)
    return order
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(OrdersController)
await app.init()
http.listen(3000)
```

`GET /orders/1` answers `{"id":"1","product":"Keyboard"}`. `GET /orders/9` answers with status 404.

To build this step by step, follow the [Quick Start](/moost/quick-start).

## What it does for you

- **Finds the method.** The decorator on the method says what it answers: `@Get()` a request, `@Message()` a WebSocket message, `@Cli()` a command, `@Step()` a workflow step, `@McpTool()` a call of an AI assistant.
- **Creates the classes** and passes them what their constructors ask for ([dependency injection](/moost/di/)).
- **Prepares the arguments**: reads them from the event, converts and [validates](/validation/) them ([pipes](/moost/pipes/)).
- **Runs shared code around the method**: access checks, logging, error formatting ([interceptors](/moost/interceptors)).

These parts work the same for all kinds of events.

## What it is not

- **No module system.** You register controllers with the app. There is no list of modules, providers or exports to maintain.
- **Not a database layer.** Use any client you like. [Atscript DB](https://db.atscript.dev/guide/what) is made to work with Moost: one class serves a [table over HTTP](https://db.atscript.dev/http/).
- **Not a UI framework.** Moost can serve a Vue app and render it on the server, see [Vite plugin](/webapp/vite). For ready-made tables and forms, see [Atscript UI](https://ui.atscript.dev/guide/what).
- **No user accounts.** Moost has the building blocks for [authentication](/webapp/auth). Login, sessions and roles come from [Aooth](https://aooth.moost.org/guide/what).

## What it is built on

- [Wooks](https://wooks.moost.org/wooks/what) runs the events. Its functions, such as `useRequest()` or `useCookies()`, work inside every Moost handler.
- [Atscript](https://atscript.dev/packages/typescript/what) describes your data in `.as` files. Moost uses it for validation and for Swagger.

## Packages

| Package | What it does |
|---|---|
| `moost` | Controllers, dependency injection, pipes, interceptors |
| [`@moostjs/event-http`](/webapp/) | HTTP server |
| [`@moostjs/event-ws`](/wsapp/) | WebSocket server |
| [`@moostjs/event-cli`](/cliapp/) | Command-line apps |
| [`@moostjs/event-wf`](/wf/) | Workflows that can pause and continue later |
| [`@moostjs/event-mcp`](/mcp/) | Tools for AI assistants (MCP) |
| [`@moostjs/swagger`](/swagger/) | OpenAPI document and Swagger UI |
| [`@moostjs/otel`](/otel/) | OpenTelemetry traces and metrics |
| [`@moostjs/vite`](/webapp/vite) | Dev server with hot reload, production build, server-side rendering |
| `create-moost` | Creates a new project: `npm create moost@latest` |
