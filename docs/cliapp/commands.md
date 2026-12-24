# Commands

A command is a method with `@Cli()`. Its path holds the words that the user types, and the arguments.

```ts
import { Cli, Controller, Param } from '@moostjs/event-cli'

@Controller()
export class DeployController {
  @Cli('deploy/:env')
  deploy(@Param('env') env: string) {
    return `Deploying to ${env}...`
  }

  @Cli('config/set/:key/:value')
  setConfig(@Param('key') key: string, @Param('value') value: string) {
    return `${key} = ${value}`
  }
}
```

```bash
my-cli deploy production          # Deploying to production...
my-cli config set region eu       # region = eu
```

You may separate the parts with a slash or with a space: `@Cli('config set :key :value')` is the same command.

## Arguments

A part that starts with `:` is an argument. `@Param('name')` reads it.

| Path | Meaning |
|---|---|
| `deploy/:env` | `env` is required. Without it, the user sees `ERROR: Arguments expected: <env>` |
| `list/:env?` | `env` may be left out and is then `undefined`. After an optional argument no required one may follow |
| `add/*` | takes one or more words. `@Param('*')` gives them joined with `/`: `add a b` gives `a/b` |

Arguments are always strings, just as the user typed them: `007` stays `'007'`, also when the parameter has the type `number`. Convert them with `Number()` or with [validation](/cliapp/options#check-the-input). More patterns are in the [Wooks routing guide](https://wooks.moost.org/cliapp/routing).

Text that starts with a dash is taken as an option. If an argument may begin with one, the user puts `--` before it: `my-cli deploy -- -x`.

## Names

```ts
import { Cli, CliAlias, Controller, Param } from '@moostjs/event-cli'

@Controller()
export class PackageController {
  @Cli('install/:package')
  @CliAlias('i')
  @CliAlias('add')
  install(@Param('package') name: string) {
    return `Installing ${name}...`
  }

  @Cli() // the name of the method: my-cli status
  status() {
    return 'All good'
  }

  @Cli('build\\:dev') // my-cli build:dev
  buildDev() {
    return 'Building for development...'
  }

  @Cli('') // my-cli, without any command
  start() {
    return 'Run "my-cli --help" to see what you can do'
  }
}
```

- `@CliAlias()` gives a command one more name. Write only the name: the arguments are added for you. With `@CliAlias('i/:package')` the command `my-cli i lodash` would not be found.
- A colon in a name needs a backslash, and in a TypeScript string that is `\\:`.
- Without an `@Cli('')` command, `my-cli` alone ends with `ERROR: Unknown command:` and exit code 1.

## What is printed

| The handler returns | Output |
|---|---|
| a string | the string |
| an array | one line for each entry; entries that are not strings as JSON |
| another object, a number, `true` | JSON, with an indent of 2 spaces |
| `0`, `false`, `null`, `undefined` | nothing |
| an `Error` | the same as if you had thrown it: `ERROR: …` and exit code 1 |

```ts
import { Cli, Controller } from '@moostjs/event-cli'

@Controller('info')
export class InfoController {
  @Cli('app')
  app() {
    return { name: 'my-app', region: 'eu' }
  }

  @Cli('regions')
  regions() {
    return ['eu', 'us']
  }
}
```

```bash
$ my-cli info app
{
  "name": "my-app",
  "region": "eu"
}
$ my-cli info regions
eu
us
```

For output while the command is still working, use `console.log()`. Send progress messages to `console.error()`: then `my-cli info app > app.json` saves only the result.

A handler may be `async`. The program ends when nothing is left to do. An open database connection or a timer keeps it running: [close them when the command is done](/cliapp/interceptors#close-connections-at-the-end).

## Next steps

- [Options](/cliapp/options): `--region eu`, `--verbose`
- [Controllers](/cliapp/controllers): put commands into groups
- [Guards and errors](/cliapp/interceptors): exit codes
