# CLI

`@moostjs/event-cli` runs your handlers as commands in the terminal. Moost reads the arguments and the options, prints what a handler returns, and writes the `--help` texts from your decorators.

```ts
// src/main.ts
import { Cli, CliApp, CliOption, Controller, Description, Param } from '@moostjs/event-cli'

@Controller()
class Commands {
  @Description('Deploys the app')
  @Cli('deploy/:env')
  deploy(
    @Param('env') env: string,
    @Description('Only show what would happen') @CliOption('dry-run') dryRun: boolean,
  ) {
    return dryRun ? `Would deploy to ${env}` : `Deploying to ${env}...`
  }
}

new CliApp().controllers(Commands).useHelp({ name: 'my-cli' }).start()
```

```bash
my-cli deploy production --dry-run   # Would deploy to production
my-cli deploy --help                 # shows the arguments and options
```

Controllers, services, pipes and interceptors work as in any Moost app, so commands can share them with your HTTP server. For a script with one or two options you do not need Moost: `parseArgs()` from `node:util` is enough.

## What each page covers

- [Quick start](/cliapp/quick-start): from an empty folder to a command that you can install
- [Commands](/cliapp/commands): names, arguments, aliases, what is printed
- [Options](/cliapp/options): flags, texts, numbers, and how to check them
- [Command groups](/cliapp/controllers): commands such as `my-cli release list`
- [Help](/cliapp/help): descriptions, examples, options for all commands
- [Guards and errors](/cliapp/interceptors): refuse a command, format errors, exit codes
- [Composables](/cliapp/composables): read options outside of the handler
- [CLI and HTTP together](/cliapp/with-http): one code base for both
- [Test a command](/cliapp/testing)
- [CLI API](/cliapp/api): all options and exports
