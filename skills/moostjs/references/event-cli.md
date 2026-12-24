# CLI Adapter — @moostjs/event-cli

Moost adapter over `@wooksjs/event-cli` for decorator-driven CLI apps.

- [Setup](#setup)
- [Commands](#commands)
- [Options](#options)
- [Controllers](#controllers)
- [Help system](#help-system)
- [Interceptors](#interceptors)
- [Advanced: MoostCli](#advanced-moostcli)
- [Gotchas](#gotchas)

## Setup

```bash
npm create moost@latest [name] -- --cli
```

### CliApp (sugar over Moost + MoostCli + help interceptor)

```ts
import { CliApp } from '@moostjs/event-cli'
import { AppController } from './controllers/app.controller'

new CliApp()
  .controllers(AppController)
  .useHelp({ name: 'my-cli' })
  .useOptions([{ keys: ['help'], description: 'Display instructions.' }])
  .start()
```

### CliApp methods

| Method | Notes |
|---|---|
| `.controllers(...)` | shortcut for `registerControllers` |
| `.useHelp(opts)` | `{ name, title, colors, lookupLevel, helpOptions, maxWidth, maxLeft, mark }` — defaults: `colors: true`, `lookupLevel: 3` |
| `.useOptions(opts)` | global CLI options for help |
| `.start()` | creates MoostCli, attaches adapter, applies help interceptor (if `useHelp`), awaits `init()` |

Handler return → stdout: string = plain; array = one line per element (strings plain, non-strings JSON); other objects = pretty 2-space JSON; returned `Error` → onError (red `ERROR:` + exit 1 by default).

## Commands

### `@Cli(path?)`

Register a CLI command. `path` segments separated by spaces or `/`; `:name` = positional. Path defaults to method name. Multiple `@Cli` on one method register multiple commands.

```ts
@Controller()
class AppController {
  @Cli()              // → `my-cli status` (method name)
  status() {}

  @Cli('')            // root command
  root() {}

  @Cli('deploy/:env')
  deploy(@Param('env') env: string) {}

  @Cli('config set')  // space = `/` → `config/set`
  configSet() {}

  @Cli('build\\:dev') // escape literal colons
  buildDev() {}
}
```

### `@CliAlias(alias)` / `@CliExample(cmd, desc?)`

Stack multiples. Aliases are command names only — positional args from the `@Cli` path are auto-appended to every alias (`@CliAlias('i/:package')` would register `i/:package/:package` and break).

```ts
@Cli('install/:package')
@CliAlias('i')
@CliAlias('add')
@CliExample('lodash', 'Install lodash') // only what follows the command: help prints `$ my-cli install lodash`
install(@Param('package') pkg: string) {}
```

### `@Param(name)` — from `moost`

```ts
@Cli('copy/:source/:dest')
copy(@Param('source') s: string, @Param('dest') d: string) {}
```

## Options

### `@CliOption(...keys)` — param

Binds to `--key` / `-k`. Long names (≥2 chars) = `--flag`, single char = `-f`. Type `boolean` = flag (no value). Type `string` (or a string type from an `.as` file; likewise for `boolean`) = the text as typed (`--id 007` → `'007'`; repeated → `string[]`; given without a value → `''`). Any other type (`number`, `string[]`, a union, a global option without `type`) is parsed by its value: `80` → number. The type counts only when every command declaring the key agrees on it. `--no-x` / `--x=false` turn a flag off. Missing registered boolean = `false`; missing non-boolean = `undefined`.

```ts
@Cli('deploy/:env')
deploy(
  @Param('env') env: string,
  @Description('Project name') @CliOption('project', 'p') project: string,
  @Description('Verbose')      @CliOption('verbose', 'v') verbose: boolean,
) {}
// my-cli deploy prod -p app -v
```

### `@CliGlobalOption({ keys, description?, value?, type? })` — class

Shows in every command's help for that controller. `type: Boolean` makes it a flag; without it the option takes the next word (`my-cli --verbose build` → verbose = `'build'`).

```ts
@Controller('build')
@CliGlobalOption({ keys: ['verbose', 'v'], description: 'Verbose logging', type: Boolean })
class BuildController { @Cli('dev') buildDev() {} }
```

### `@Description`, `@Optional`, `@Value` (from `moost`)

`@Description` → docs for help. `@Optional` → mark not required. `@Value('<path>')` → placeholder in help output (cosmetic only — does NOT set a default; use `??`).

## Controllers

```ts
@Controller('user')
class UserController {
  @Cli('create/:name') create(@Param('name') n: string) {}
  @Cli('delete/:name') delete(@Param('name') n: string) {}
}
// my-cli user create Alice

// Nesting: child prefix is appended.
@Controller('add')
class RemoteAddController {
  @Cli(':name/:url') add(@Param('name') n: string, @Param('url') u: string) {}
}
@Controller('remote')
@ImportController(RemoteAddController)
class RemoteController { @Cli('list') list() {} }
// my-cli remote list   |   my-cli remote add origin git@…
```

Final path = **controller prefix** + **child prefix** + **`@Cli` path**. Register only top-level controllers — `@ImportController` auto-registers descendants.

## Help system

Three equivalent ways:

- `new CliApp().useHelp({ name: 'my-cli' })` — simplest
- Global: `app.applyGlobalInterceptors(cliHelpInterceptor({ colors, lookupLevel, helpOptions }))`
- Scoped: `@CliHelpInterceptor({ colors: true, lookupLevel: 3 })` on class/method

`cliHelpInterceptor` options: `helpOptions?: string[]` (flags triggering help, default `['help']`; they work before the command too: `my-cli --help deploy`; `-h`: list it here, or declare the option as `{ keys: ['help', 'h'] }`; `my-cli -h` alone prints the root help), `colors?: boolean`, `lookupLevel?: number` ("did you mean?" depth).

`useHelp(opts)` options: `name`, `title`, `colors` (default `true`), `lookupLevel` (default `3`), `helpOptions` (default `['help']`), `maxWidth`, `maxLeft`, `mark`.

Help output sections: DESCRIPTION / USAGE / ARGUMENTS / OPTIONS (with `@Value` placeholders) / EXAMPLES (from `@CliExample`).

Unknown command + `lookupLevel > 0` → "did you mean?" via `useCommandLookupHelp()` from `@wooksjs/event-cli`.

## Interceptors

Use helpers from `moost` (some re-exported by `@moostjs/event-cli`).

| Symbol | Re-exported by event-cli? |
|---|---|
| `defineBeforeInterceptor(fn, priority?)` | yes |
| `defineAfterInterceptor(fn, priority?)` | yes |
| `defineInterceptor(hooks, priority?)` | yes |
| `defineErrorInterceptor(fn, priority?)` | **no — import from `moost`** |
| `TInterceptorPriority` | **type-only — import the enum value from `moost`** |

Priority order: see [interceptors.md](./interceptors.md). Typical CLI use: help at `BEFORE_ALL`, env/permission checks at `GUARD`, error formatting at `CATCH_ERROR`.

```ts
import { defineBeforeInterceptor, defineErrorInterceptor, TInterceptorPriority } from 'moost'

const envGuard = defineBeforeInterceptor(() => {
  if (!process.env.CI_TOKEN) { console.error('CI_TOKEN required'); process.exit(1) }
}, TInterceptorPriority.GUARD)

app.applyGlobalInterceptors(
  defineErrorInterceptor((e, reply) => { console.error(`Error: ${e.message}`); reply('') },
    TInterceptorPriority.CATCH_ERROR),
)
```

Class-based timing example (needs `FOR_EVENT` for per-command state):

```ts
@Interceptor(TInterceptorPriority.BEFORE_ALL, 'FOR_EVENT')
class Timing {
  private start = 0
  @Before() recordStart() { this.start = performance.now() }
  @After()  log() { console.log(`${(performance.now() - this.start).toFixed(1)}ms`) }
}
```

Apply via `@Intercept(fn)` on method (single command) / on class (all commands in controller) / `app.applyGlobalInterceptors(fn)` (every command).

## Advanced: MoostCli

Low-level adapter. Use when: pre-configured `WooksCli`, multi-adapter (CLI + HTTP), custom `onError`.

```ts
new MoostCli({
  wooksCli?: WooksCli | TWooksCliOptions,
  debug?: boolean,
  globalCliOptions?: { keys: string[]; description?: string; type?: TFunction }[],
})
```

```ts
const app = new Moost()
app.applyGlobalInterceptors(cliHelpInterceptor({ colors: true, lookupLevel: 3 }))
app.registerControllers(AppController)
app.adapter(new MoostCli({
  wooksCli: { cliHelp: { name: 'my-cli' } },
  globalCliOptions: [{ keys: ['help'], description: 'Display instructions.' }],
}))
await app.init()
```

### Wooks composables

From `@wooksjs/event-cli` / `@wooksjs/event-core`:

| Composable | Purpose |
|---|---|
| `useCliOption(name)` | read one option (what `@CliOption` uses) |
| `useCliOptions()` | read all parsed options |
| `useRouteParams()` | positional args (what `@Param` uses) |
| `useCliHelp()` | programmatic help renderer |

`cliKind` — event kind marker, re-exported from `@moostjs/event-cli`.

### Multi-adapter CLI + HTTP

`cliHelpInterceptor` acts on CLI events only: a global one leaves HTTP requests (an unknown address → 404) and other events alone.

```ts
@Controller('health')
class HealthController {
  @Cli('check')
  @Get('check')
  check() { return { status: 'ok', uptime: process.uptime() } }
}
```

## Gotchas

- `@Cli()` with no arg → **method name** path. `@Cli('')` = root.
- Literal colons must be escaped: `@Cli('build\\:dev')`.
- Missing registered boolean flags → `false`; missing non-boolean options → `undefined`.
- `@Optional` doesn't set a default — use `??`.
- `@Value` is cosmetic only.
- Registering a child controller directly AND via `@ImportController` duplicates commands.
- `reply(v)` in a before-interceptor skips the handler.
- Help interceptor runs at `BEFORE_ALL` — before guards.
- The command runs at the end of `init()`, after EVERY adapter's `onInit` — a command can start a workflow whatever the `app.adapter()` order.
- `CliApp.start()` calls `init()` internally — don't call it again.
- `defineErrorInterceptor` is **not** re-exported from `@moostjs/event-cli` — import from `moost`.
- `TInterceptorPriority` is a **type-only** re-export from `@moostjs/event-cli`; using it as a value (`TInterceptorPriority.GUARD`) requires importing the enum from `moost`.
- `MoostCli` handles unmatched commands (root `--help`, suggestions) through its own `onNotFound`: the `wooksCli` options accept none (use `onUnknownCommand`); a `WooksCli` instance created with its own `onNotFound` keeps it, and then has no root help or suggestions.

## See also

- [interceptors.md](./interceptors.md) — priority order, phases, functional vs class-based API
- [core.md](./core.md) — Moost app setup, controllers, DI registration
