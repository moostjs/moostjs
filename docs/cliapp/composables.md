# CLI Composables

A composable is a function that reads the current command, from any code that the command calls: a service, an interceptor, a helper. Use them where you have no parameters of a handler.

```ts
import { Cli, CliOption, Controller, Param } from '@moostjs/event-cli'
import { useCliOption } from '@wooksjs/event-cli'
import { Injectable } from 'moost'

@Injectable()
class Output {
  detail(text: string) {
    if (useCliOption('verbose')) console.error(text)
  }
}

@Controller()
export class DeployController {
  constructor(private output: Output) {}

  @Cli('deploy/:env')
  deploy(@Param('env') env: string, @CliOption('verbose', 'v') verbose: boolean) {
    this.output.detail('Reading the configuration')
    return `Deployed to ${env}`
  }
}
```

```bash
$ my-cli deploy staging -v
Reading the configuration
Deployed to staging
```

They come from Wooks, the library below Moost. A project made with `npm create moost` has it installed. Otherwise run `npm install @wooksjs/event-cli`.

| Composable | Gives |
|---|---|
| `useCliOption(name)` | the value of one option. Any of its names works: `'verbose'` also finds `-v` |
| `useCliOptions()` | an object with all options as the user typed them. `_` holds the words of the command |
| `useRouteParams()` | the arguments: `useRouteParams().get('env')`. All of them: `useRouteParams().params` |
| `useCliHelp()` | the help texts, see below |
| `useLogger(name)` | the [logger](/moost/logging) |

- Call a composable while a command runs, not at the top of a file.
- An option must be declared somewhere for its type to count: with `@CliOption()`, `@CliGlobalOption()` or `useOptions()`. Otherwise `--verbose` takes the next word as its value.
- `useCliOptions()` does not join the names of an option: with `-v` it has `v: true` and `verbose: false`.

## Print the help

```ts
import { Cli, Controller, Description } from '@moostjs/event-cli'
import { useCliHelp } from '@wooksjs/event-cli'

@Controller()
export class RootController {
  @Description('Deploys and checks your apps')
  @Cli('')
  root() {
    useCliHelp().print(true)
  }
}
```

Now `my-cli` without a command shows the same as `my-cli --help`. `print(true)` uses colors, `render(80, false)` gives the lines as an array instead.

## Next steps

- [Options](/cliapp/options)
- [Wooks CLI](https://wooks.moost.org/cliapp/): the library that finds and runs the command
