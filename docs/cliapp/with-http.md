# CLI and HTTP Together

The same controllers and services can answer HTTP requests and run as commands. A method takes a decorator of each kind:

```ts
// src/orders.controller.ts
import { Cli } from '@moostjs/event-cli'
import { Get } from '@moostjs/event-http'
import { Controller, Param } from 'moost'

@Controller('orders')
export class OrdersController {
  @Get(':id')
  @Cli('show/:id')
  show(@Param('id') id: string) {
    return { id, product: 'Keyboard' }
  }
}
```

`GET /orders/1` and `my-cli orders show 1` call the same method. A method with only one of the decorators exists only there. Keep in mind that the parts of the request, such as `@Body()` and `@Query()`, do not exist in a command, and `@CliOption()` does not exist in a request.

There are two ways to start such an app.

## Two programs

One file starts the server, the other one the commands:

```ts
// src/server.ts
import { MoostHttp } from '@moostjs/event-http'
import { Moost } from 'moost'
import { OrdersController } from './orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(OrdersController).init()
await http.listen(3000)
```

```ts
// src/cli.ts
import { CliApp } from '@moostjs/event-cli'
import { OrdersController } from './orders.controller'

new CliApp().controllers(OrdersController).useHelp({ name: 'my-cli' }).start()
```

This is the simple way: each program loads only what it needs. A bundler needs both files as its input.

## One program with a serve command

One program can do both if the server starts only when a command asks for it:

```ts
// src/main.ts
import { Cli, CliApp, CliOption, Controller, Description } from '@moostjs/event-cli'
import { MoostHttp } from '@moostjs/event-http'
import { createLogger, loggerConsoleTransport } from 'moost'
import { OrdersController } from './orders.controller'

@Controller()
class ServerController {
  constructor(private http: MoostHttp) {}

  @Description('Starts the HTTP server')
  @Cli('serve')
  async serve(@CliOption('port') port: number = 3000) {
    await this.http.listen(port)
    return `Listening on http://localhost:${port}`
  }
}

const app = new CliApp({
  // only warnings and errors: otherwise every command prints the list of HTTP routes
  logger: createLogger({ level: 2, transports: [loggerConsoleTransport] }),
})
app.adapter(new MoostHttp())
app.controllers(OrdersController, ServerController).useHelp({ name: 'my-cli' }).start()
```

```bash
my-cli serve --port 8080    # runs until you stop it
my-cli orders show 1        # prints the order and ends
```

::: warning Do not call listen() next to start()
A CLI app runs a command each time it starts. With `http.listen(3000)` in the main file, `my-cli orders show 1` would open the port too and never end. And if you start the program without a command, it stops with `Unknown command` and exit code 1, before the server answers anything.
:::

## Workflows

A command can also start a workflow: see [From a command](/wf/http#from-a-command).

## Next steps

- [HTTP overview](/webapp/)
- [Several adapters in one interceptor](/moost/interceptors#apply-an-interceptor)
- [Shut the app down](/moost/app-dispose) when the process gets a signal
