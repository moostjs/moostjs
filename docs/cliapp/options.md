# Options

Options are the parts of a command that start with a dash: `--region eu`, `--dry-run`, `-d`. `@CliOption()` puts one into a parameter of your handler.

```ts
import { Cli, CliOption, Controller, Description, Param } from '@moostjs/event-cli'

@Controller()
export class DeployController {
  @Cli('deploy/:env')
  deploy(
    @Param('env') env: string,
    @Description('Region to deploy to') @CliOption('region', 'r') region: string = 'eu',
    @Description('Only show what would happen') @CliOption('dry-run', 'd') dryRun: boolean,
  ) {
    return `${dryRun ? 'Would deploy' : 'Deploying'} to ${env} in ${region}`
  }
}
```

```bash
my-cli deploy production --region us --dry-run   # Would deploy to production in us
my-cli deploy production -r us -d                # the same
my-cli deploy production                         # Deploying to production in eu
```

List all names of the option: `region` is used as `--region`, a single letter such as `r` as `-r`. The user can write options before or after the arguments, and with a space or `=` before the value. Several short flags can be joined: `-dv` is `-d -v`.

`@Description()` is the text in [`--help`](/cliapp/help).

## What your handler receives

The type of the parameter decides how the option is read:

| Type | The user types | You get |
|---|---|---|
| `boolean` | `--watch` | `true` |
| | `--no-watch` or `--watch=false` | `false` |
| | nothing | `false` |
| `string` | `--commit 007` | `'007'` |
| | `--commit`, and nothing after it | `''` |
| | nothing | `undefined` |
| `number` | `--port 80` | `80` |
| | `--port abc` | `'abc'`, a string |
| | `--port`, and nothing after it | `true` |
| `string[]` | `--tag a --tag b` | `['a', 'b']` |
| | `--tag a` | `'a'`, not an array |

- For all types except `boolean` and `string`, the text decides: what looks like a number becomes a number, and `007` becomes `7`.
- An option that is given twice arrives as an array, also with the type `string`.
- Write the exact type. `verbose?: boolean` is fine, but `boolean | undefined` and `string | boolean` count as "other types".
- An option that no command declares is not an error. It is ignored.

::: warning A value can disappear into an option
Every option that is not `boolean` takes the next word as its value. In `my-cli deploy --region production` the region is `production`, and the argument is missing.
:::

::: warning One name, one type in the whole app
If one command declares `--verbose` as `boolean` and another as `string`, the type counts for neither of them, and `--verbose` takes the next word. Use the same type everywhere. The same goes for options for [all commands](/cliapp/help#options-for-all-commands).
:::

## Defaults

Give the parameter a default value, as with `region` above, and write its type too: from `region = 'eu'` alone Moost cannot see that it is a `string`.

A flag that is left out is `false`, never `undefined`, so a default of `true` has no effect. Name the flag the other way round: `--skip-tests` instead of `--tests`.

For a list, `[tags ?? []].flat()` gives an array in all three cases: no tag, one tag, several tags.

`@Optional()` changes nothing about how options are read. You need it only for the check below.

## Check the input

`--port abc` reaches your handler as a string, whatever the type says. You can check it by hand and throw an error, or describe the values in an [Atscript](https://atscript.dev/packages/typescript/what) file:

```atscript
// src/types.as
export type Env = 'staging' | 'production'

@expect.int
@expect.min 1
export type Replicas = number
```

```ts
// src/main.ts
import { coercionPipe, validatorPipe } from '@atscript/moost-validator'
import { Cli, CliApp, CliOption, Controller, Optional, Param } from '@moostjs/event-cli'
import { Env, Replicas } from './types.as'

@Controller()
class Commands {
  @Cli('scale/:env/:replicas')
  scale(
    @Param('env') env: Env,
    @Param('replicas') replicas: Replicas,
    @CliOption('max') @Optional() max?: Replicas,
  ) {
    return `${env}: ${replicas} replicas, at most ${max ?? replicas}`
  }
}

const app = new CliApp()
app.applyGlobalPipes(coercionPipe(), validatorPipe())
app.controllers(Commands).useHelp({ name: 'my-cli' }).start()
```

```bash
my-cli scale staging 3            # staging: 3 replicas, at most 3
my-cli scale staging 0            # ERROR: Expected minimum 1, got 0
my-cli scale staging 3 --max x    # ERROR: Expected number, got string
```

- `coercionPipe()` turns arguments into numbers and booleans. Options already are.
- `@Optional()` allows the option to be missing. Without it, a missing value is an error.
- A union from an `.as` file is read by its value. So `--level 1` is a number, and the type `'1' | '2'` refuses it.

The packages to install, and the plugin for `.as` files, are in the [Validation guide](/validation/). In a CLI project the plugin goes into `rolldown.config.ts`:

```ts
// rolldown.config.ts
import { defineConfig } from 'rolldown'
import atscript from 'unplugin-atscript/rolldown'

export default defineConfig({
  input: 'src/main.ts',
  output: { format: 'esm', file: 'dist/main.js' },
  plugins: [atscript()],
  external: [/^(moost|wooks|@(moostjs|wooksjs|prostojs)\/.+)$/],
})
```

## Next steps

- [Help](/cliapp/help): placeholders for values, options for all commands
- [Composables](/cliapp/composables): read an option in a service
- [Pipes](/moost/pipes/): change values before they reach the handler
