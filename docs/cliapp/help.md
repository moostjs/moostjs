# Help

`useHelp()` gives your program a `--help` option. The texts come from the decorators of your commands.

```ts
// src/main.ts
import {
  Cli,
  CliApp,
  CliExample,
  CliOption,
  Controller,
  Description,
  Param,
} from '@moostjs/event-cli'
import { Value } from 'moost'

@Controller()
class DeployController {
  @Description('Deploys the app')
  @Cli('deploy/:env')
  @CliExample('staging', 'Deploy to staging')
  @CliExample('production -r us', 'Deploy to production in the US')
  deploy(
    @Description('staging or production') @Param('env') env: string,
    @Description('Region to deploy to') @CliOption('region', 'r') @Value('<eu>') region: string,
  ) {
    return `Deploying to ${env} in ${region ?? 'eu'}`
  }
}

new CliApp()
  .controllers(DeployController)
  .useHelp({ name: 'my-cli' })
  .useOptions([{ keys: ['help', 'h'], description: 'Shows this help', type: Boolean }])
  .start()
```

`my-cli deploy --help` prints:

```txt
DESCRIPTION
  Deploys the app

USAGE
  $ my-cli deploy <env>

ARGUMENTS
  <env>                             • staging or production

OPTIONS
  --help, -h                        • Shows this help
  --region=<eu>, -r=…               • Region to deploy to

EXAMPLES
  # Deploy to staging
  $ my-cli deploy staging

  # Deploy to production in the US
  $ my-cli deploy production -r us
```

| Decorator | Where it appears |
|---|---|
| `@Description()` on the method | `DESCRIPTION`, and in the list of all commands |
| `@Description()` on a parameter | next to the argument or the option |
| `@Value('<eu>')` | after the name of the option: `--region=<eu>`. It is only a hint, not a default |
| `@CliExample(text, comment)` | `EXAMPLES`. Write only what comes after the command: `my-cli deploy` is added for you |

`@Value()` comes from `moost`, all others from `@moostjs/event-cli`.

## Where help works

- `my-cli --help` lists all commands.
- `my-cli deploy --help` and `my-cli --help deploy` show one command. Its arguments may be missing.
- `--help` is answered before your guards and the handler run.

`--help` works without `useOptions()`. The entry there only makes it visible under `OPTIONS`, and adds `-h` as a second name.

## Options for all commands

An option such as `--verbose` often belongs to every command. Declare it once, so that it appears in every help text:

```ts
import { Cli, CliApp, CliGlobalOption, Controller } from '@moostjs/event-cli'
import { useCliOption } from '@wooksjs/event-cli'

@Controller('build')
@CliGlobalOption({ keys: ['minify', 'm'], description: 'Makes the output smaller', type: Boolean })
class BuildController {
  @Cli('app')
  app() {
    return `minify: ${useCliOption('minify')}, verbose: ${useCliOption('verbose')}`
  }
}

new CliApp()
  .controllers(BuildController)
  .useHelp({ name: 'my-cli' })
  .useOptions([{ keys: ['verbose', 'v'], description: 'Prints more', type: Boolean }])
  .start()
```

- `useOptions()` is for all commands, `@CliGlobalOption()` for those of one controller.
- Read the value with [`useCliOption()`](/cliapp/composables), or with `@CliOption()` in a parameter.
- `type: Boolean` makes it a flag. Without it, the option takes the next word as its value: in `my-cli --verbose build app` the word `build` would be lost.
- `@CliGlobalOption()` also takes `value`, the same hint as `@Value()`.

## Options of useHelp

| Option | Default | Meaning |
|---|---|---|
| `name` | the name of the started file | the name of your program in the examples and suggestions |
| `title` | | a title in a box above every help text |
| `colors` | `true` | colors in the help texts |
| `helpOptions` | `['help']` | the options that ask for help. `['help', 'h']` adds `-h`, but does not list it under `OPTIONS` |
| `lookupLevel` | `3` | how far to look for [commands to suggest](#unknown-commands). `0` turns off the suggestions and the message `Arguments expected` |
| `maxWidth` | `100` | width of the text in characters |
| `maxLeft` | `35` | width of the left column |
| `mark` | `•` | the sign before each description |

## Unknown commands

When a command is not complete, Moost suggests the ones that begin with the same letters or words, up to seven:

```txt
$ my-cli depl
ERROR: Wrong command, did you mean:
  $ my-cli deploy
```

`lookupLevel` is the number of words that may be dropped from the end to find something: `my-cli build foo` still suggests `my-cli build app`.

This does not correct typing mistakes: `my-cli depoly` only prints `ERROR: Unknown command: depoly`. The exit code is 1 in all these cases.

## Help without CliApp {#other-help-options}

With [`MoostCli`](/cliapp/api#moostcli) you add the help yourself:

```ts
import { cliHelpInterceptor } from '@moostjs/event-cli'
import { Moost } from 'moost'

const app = new Moost()
app.applyGlobalInterceptors(
  cliHelpInterceptor({ helpOptions: ['help', 'h'], colors: true, lookupLevel: 3 }),
)
```

`@CliHelpInterceptor({ helpOptions: ['usage'] })` on a controller or a method adds help for its commands only, here with the option `--usage`. `lookupLevel` has no effect there, because an unknown command belongs to no controller.

## Next steps

- [Guards and errors](/cliapp/interceptors)
- [Composables](/cliapp/composables#print-the-help): print the help from your code
