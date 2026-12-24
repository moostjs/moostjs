# CLI API

All options and exports of `@moostjs/event-cli`. The guides start at the [overview](/cliapp/).

## CliApp

`CliApp` is a [`Moost`](/moost/api) app with a CLI adapter and the help built in. `new CliApp(options)` takes the options of `new Moost()`. All methods except `start()` return the app, so you can chain them.

| Method | Meaning |
|---|---|
| `controllers(...controllers)` | the same as [`registerControllers()`](/moost/controllers#register-controllers) |
| `useHelp(options)` | turns on `--help` and suggestions, see [Options of useHelp](/cliapp/help#options-of-usehelp) |
| `useOptions(options)` | [options for all commands](/cliapp/help#options-for-all-commands): a list of `{ keys, description?, type? }` |
| `start()` | starts the app and runs the command from `process.argv` |

`start()` returns a promise. It resolves when the app is ready, not when the command is done.

## MoostCli

`MoostCli` is the adapter that `CliApp` uses. Take it when you need the options of Wooks, or `debug`:

```ts
import { Cli, cliHelpInterceptor, Controller, MoostCli } from '@moostjs/event-cli'
import { Moost } from 'moost'

@Controller()
class StatusController {
  @Cli('status')
  status() {
    return 'All good'
  }
}

const app = new Moost()
app.applyGlobalInterceptors(cliHelpInterceptor({ colors: true, lookupLevel: 3 }))
app.registerControllers(StatusController)
app.adapter(
  new MoostCli({
    wooksCli: { cliHelp: { name: 'my-cli' } },
    globalCliOptions: [{ keys: ['help'], description: 'Shows this help' }],
  }),
)
await app.init()
```

| Option | Default | Meaning |
|---|---|---|
| `wooksCli` | | options of Wooks (below), or your own `WooksCli` object |
| `globalCliOptions` | | the same list as in `useOptions()` |
| `debug` | `false` | prints the registered commands and the messages of dependency injection |

The command runs at the end of `init()`, after all other adapters are ready.

### Options of Wooks

| Option | Meaning |
|---|---|
| `cliHelp` | `name`, `title`, `maxWidth`, `maxLeft` and `mark`, as in [`useHelp()`](/cliapp/help#options-of-usehelp) |
| `onError(error)` | called with every error instead of printing it and ending with exit code 1. Set the exit code yourself |
| `onUnknownCommand(words, raiseError)` | called when no command matches and there is nothing to suggest. `raiseError()` prints the usual message and exits |
| `logger` | the logger of the adapter |

There is no `onNotFound` here: Moost needs it for the help of the whole program and for suggestions. A `WooksCli` object of your own that has an `onNotFound` keeps it, and then both are missing.

## Decorators

| Decorator | On | Meaning |
|---|---|---|
| `@Cli(path?)` | method | [a command](/cliapp/commands). Without a path, the name of the method |
| `@CliAlias(name)` | method | one more name |
| `@CliExample(text, comment?)` | method | [an example](/cliapp/help) in the help |
| `@CliOption(...names)` | parameter | [the value of an option](/cliapp/options) |
| `@CliGlobalOption({ keys, description?, value?, type? })` | class | an option for all commands of the class |
| `@CliHelpInterceptor(options?)` | class, method | [help](/cliapp/help#other-help-options) for these commands only |

`@Param`, `@Controller`, `@Intercept`, `@Description`, `@Optional`, `defineBeforeInterceptor`, `defineAfterInterceptor` and `defineInterceptor` are the ones of `moost`, exported here too. Everything else, such as `@Value`, `@ImportController`, `defineErrorInterceptor` and `TInterceptorPriority`, you import from `moost`.

## cliHelpInterceptor

`cliHelpInterceptor(options?)` answers `--help`. `useHelp()` adds it for you.

| Option | Default | Meaning |
|---|---|---|
| `helpOptions` | `['help']` | the options that ask for help |
| `colors` | `true` | colors in the help |
| `lookupLevel` | off | suggestions for [unknown commands](/cliapp/help#unknown-commands) |

## Composables

`useCliOption()`, `useCliOptions()`, `useRouteParams()` and `useCliHelp()` come from `@wooksjs/event-cli`. See [Composables](/cliapp/composables).

`cliKind`, exported from here, names CLI events for [code that works with several adapters](/moost/custom-adapters).
