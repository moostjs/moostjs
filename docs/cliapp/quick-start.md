# CLI Quick Start

You create a command-line app, add a command of your own, and install it as a program. It takes about five minutes.

You need Node.js 20.19 or newer (with Node.js 22: 22.12 or newer).

## 1. Create a project

```bash
npm create moost@latest my-cli -- --cli
```

The command asks one question, about a linter. Press Enter. Then install and run the example command:

```bash
cd my-cli
npm install
npm run dev -- hello World
```

After the lines of the build you see `Hello, World!`. `npm run dev` builds the app and runs it. Everything after `--` goes to your app, so also try:

```bash
npm run dev -- hello World -u      # HELLO, WORLD!
npm run dev -- hello --help        # what the command does and what it takes
```

::: tip Do not forget the `--`
Without it, npm keeps the options for itself: `npm run dev hello World -u` prints `Hello, World!`.
:::

## 2. Add a command

A command is a method with `@Cli()`, in a class with `@Controller()`:

```ts
// src/deploy.controller.ts
import { Cli, CliOption, Controller, Description, Param } from '@moostjs/event-cli'

@Controller()
export class DeployController {
  @Description('Deploys the app')
  @Cli('deploy/:env')
  deploy(
    @Description('staging or production') @Param('env') env: string,
    @Description('Only show what would happen') @CliOption('dry-run', 'd') dryRun: boolean,
  ) {
    if (env !== 'staging' && env !== 'production') {
      throw new Error(`Unknown environment: ${env}`)
    }
    return dryRun ? `Would deploy to ${env}` : `Deploying to ${env}...`
  }
}
```

- `:env` is an argument. `@Param('env')` reads it.
- `@CliOption('dry-run', 'd')` reads `--dry-run`, or `-d` for short. The type `boolean` makes it a flag without a value.
- What you return is printed.

Register the controller in `src/main.ts`. Add the import, and add the class to the call that is already there:

```ts
import { DeployController } from './deploy.controller'

new CliApp()
  .controllers(Commands, DeployController)
```

## 3. Try it

```bash
npm run dev -- deploy staging -d   # Would deploy to staging
npm run dev -- deploy mars         # ERROR: Unknown environment: mars
npm run dev -- deploy              # ERROR: Arguments expected: <env>
npm run dev -- --help              # the list of all commands
```

A command that fails prints the message of the error and ends with exit code 1, so scripts and CI servers notice it.

## 4. Install it

```bash
npm run build
npm link
```

Now `my-cli deploy staging` works in every folder of your computer. The name comes from the `bin` field in `package.json`. After a change, `npm run build` is enough. `npm rm -g my-cli` removes the command.

To give the program to others, publish the package with `npm publish`. It contains `bin.js` and the built `dist` folder.

## Next steps

- [Commands](/cliapp/commands) and [Options](/cliapp/options): everything a command can take
- [Help](/cliapp/help): make `--help` useful
- [Guards and errors](/cliapp/interceptors): exit codes, one format for all errors
- [Core Concepts](/moost/): services, pipes and the other words of Moost
