# Guards and Errors

This page shows how to refuse a command, how to change error messages, and which exit code your program returns. How interceptors work in general is explained on the page [Interceptors](/moost/interceptors).

## Refuse a command

A guard runs before the handler and before its arguments are read. Throw an error to refuse the command:

```ts
// src/deploy.controller.ts
import { Cli, Controller, defineBeforeInterceptor, Intercept, Param } from '@moostjs/event-cli'
import { TInterceptorPriority } from 'moost'

const needsToken = defineBeforeInterceptor(() => {
  if (!process.env.DEPLOY_TOKEN) throw new Error('Set DEPLOY_TOKEN first')
}, TInterceptorPriority.GUARD)

@Controller()
export class DeployController {
  @Intercept(needsToken)
  @Cli('deploy/:env')
  deploy(@Param('env') env: string) {
    return `Deploying to ${env}...`
  }
}
```

```bash
$ my-cli deploy production
ERROR: Set DEPLOY_TOKEN first
```

- On the class, `@Intercept(needsToken)` guards all its commands. `app.applyGlobalInterceptors(needsToken)` guards the whole app, and then also runs for commands that do not exist.
- `--help` works without the token, because help is answered before guards run.
- `defineErrorInterceptor` and `TInterceptorPriority` come from `moost`, not from `@moostjs/event-cli`.

## Exit codes

| What happened | Exit code |
|---|---|
| The command returned, or help was shown | 0 |
| The handler, a guard or a check threw an error, or the handler returned one | 1 |
| Unknown command, or a missing argument | 1 |

Errors go to `stderr`. For another code, set `process.exitCode`:

```ts
import { Cli, Controller } from '@moostjs/event-cli'

@Controller()
export class CheckController {
  @Cli('check')
  check() {
    const problems = ['README is missing']
    if (problems.length > 0) process.exitCode = 2
    return problems
  }
}
```

If you throw as well, the code is always 1.

## Give all errors your own format

```ts
// src/main.ts
import { CliApp } from '@moostjs/event-cli'
import { defineErrorInterceptor, TInterceptorPriority } from 'moost'
import { DeployController } from './deploy.controller'

const errorFormat = defineErrorInterceptor((error, reply) => {
  console.error(`✖ ${error.message}`)
  if (process.env.DEBUG) console.error(error.stack)
  process.exitCode = 1
  reply(null)
}, TInterceptorPriority.BEFORE_ALL)

const app = new CliApp()
app.applyGlobalInterceptors(errorFormat)
app.controllers(DeployController).useHelp({ name: 'my-cli' }).start()
```

::: warning Set the exit code yourself
`reply()` tells Moost that the error is solved. Without the line `process.exitCode = 1` the program ends with 0, and a CI server takes the failed command for a success.
:::

- `reply(null)` prints nothing. `reply('')` would print an empty line.
- With the priority `BEFORE_ALL`, the interceptor also sees the refusals of guards, missing arguments and suggestions. With the default priority it sees only errors of the handler and its arguments.
- To keep the red `ERROR:` and the exit code 1, and change only the text, reply with an error: `reply(new Error('…'))`.
- The message `Unknown command: …` is not an error of a handler, so no interceptor sees it. You can change it with [`onUnknownCommand`](/cliapp/api#options-of-wooks).

## Close connections at the end

A program ends when nothing is left to do. An open database connection keeps it running for ever. Put the closing into a [`@MoostDispose()` method](/moost/app-dispose) of the service, and shut the app down after each command:

```ts
import { Cli, CliApp, Controller } from '@moostjs/event-cli'
import { defineInterceptor, Injectable, MoostDispose, TInterceptorPriority } from 'moost'

@Injectable()
class Database {
  private connection = setInterval(() => {}, 1000) // stands for a real connection

  async countOrders() {
    return 3
  }

  @MoostDispose()
  close() {
    clearInterval(this.connection)
  }
}

@Controller('orders')
class OrdersController {
  constructor(private db: Database) {}

  @Cli('count')
  async count() {
    return `${await this.db.countOrders()} orders`
  }
}

const app = new CliApp()
const shutdown = defineInterceptor(
  { after: () => app.dispose(), error: () => app.dispose() },
  TInterceptorPriority.BEFORE_ALL,
)
app.applyGlobalInterceptors(shutdown)
app.controllers(OrdersController).useHelp({ name: 'my-cli' }).start()
```

## Next steps

- [After and error hooks](/moost/interceptor-hooks): how several interceptors work together, how to measure time
- [Test a command](/cliapp/testing): check output and exit code
- [Validation](/cliapp/options#check-the-input): refuse wrong input
