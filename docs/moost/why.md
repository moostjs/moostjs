# Why Moost

Moost gives your code a structure: controllers, dependency injection, pipes and interceptors. If you know NestJS, you know the idea. This page says what is different, and when another tool is the better choice.

## What is different

### No modules

In NestJS a class belongs to a module, and a module [encapsulates its providers](https://docs.nestjs.com/modules). To use a service from another module, you export it there and import that module here.

Moost has no modules. You mark a class with `@Injectable()`, ask for it in a constructor, and get it. You register controllers with the app, and a controller can [import others](/moost/controllers#nest-controllers).

The price: nothing keeps one part of the app from using the services of another. If you want that border, you have to keep it yourself.

### One model for four kinds of events

HTTP, WebSocket, the command line and workflows each have an adapter made by the Moost project. All four use the same controllers, services, pipes and interceptors. One class can answer a request and a command ([example](/moost/#adapter)).

NestJS covers HTTP and WebSockets too, and has a package for workflows. It also covers GraphQL and message brokers, for which Moost has no adapter. For command-line apps its docs use a third-party package, [nest-commander](https://docs.nestjs.com/recipes/nest-commander).

### Functions for the details of a request

A handler does not need the request object as an argument. You call a function where you need the data, also in a service or an interceptor:

```ts
import { useCookies } from '@wooksjs/event-http'

export function currentTheme() {
  return useCookies().getCookie('theme') ?? 'light'
}
```

The cookies are parsed when you ask for them, not before. The same goes for the request body: when a guard refuses the request, the body is not parsed at all.

### Types that validate

You write a type once in an [Atscript](https://atscript.dev/packages/typescript/what) file. The same type checks the request, and [Swagger](/swagger/) reads its schema. See [Validation](/validation/).

### The rest of the backend

The packages below come from the same people as Moost, and are made to work with it:

| You need | Package |
|---|---|
| Sign-in, sessions, second factor, sign-in with other providers, invites, roles and permissions down to the column | [Aooth](https://aooth.moost.org/guide/what) |
| Tables on SQLite, PostgreSQL, MySQL or MongoDB, with schema sync and REST endpoints | [Atscript DB](https://db.atscript.dev/guide/what) |
| Forms and tables for Vue and React, from the same types | [Atscript UI](https://ui.atscript.dev/guide/what) |
| Background jobs on Redis, with retries, delays and limits | [`@prostojs/redisjm`](https://github.com/prostojs/redisjm) |
| Processes that wait for people, for hours or days | [Workflows](/wf/) |
| OpenAPI documents, tracing | [Swagger](/swagger/), [OpenTelemetry](/otel/) |

### Speed

In our [benchmark](/webapp/benchmarks), Moost serves more requests per second than NestJS on Fastify. Much of this lead comes from requests with a large body and a wrong login: Moost refuses them without reading the body. In the test where each handler also calls Redis, NestJS is slightly ahead if you leave those requests out. So do not choose either of them for speed alone.

## When to choose Moost

- You want controllers and dependency injection without modules.
- Your app has more than one entrance: an API and a command-line tool, or an API and WebSockets.
- Your processes ask people for input step by step, with forms or links by email ([workflows](/wf/)).
- You build the API and a Vue front end in one project ([server-side rendering](/webapp/ssr)).

## When not to

- **You need GraphQL or a message broker.** Moost has no adapter for GraphQL, Kafka or RabbitMQ, and no package for email templates or file storage. You connect such libraries yourself, or [write an adapter](/moost/custom-adapters). NestJS has [first-party packages](https://docs.nestjs.com/faq/batteries-included) for them.
- **You want a big community.** Moost is a small project. You will find few answers, courses or colleagues who know it already.
- **You cannot turn on the older decorators.** Moost needs the TypeScript options `experimentalDecorators` and `emitDecoratorMetadata`. It does not work with the standard JavaScript decorators.
- **You deploy to a runtime without Node's modules.** Moost uses `node:async_hooks`, `node:http` and others. It needs Node.js, or a runtime that has these modules too.
- **You have a handful of routes.** [Wooks](https://wooks.moost.org/wooks/what) alone, without classes and decorators, is less to learn.
