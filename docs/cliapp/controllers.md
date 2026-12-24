# Command Groups

A controller with a prefix groups commands under one word, such as `my-cli release list` and `my-cli release create`.

```ts
// src/release.controller.ts
import { Cli, Controller, Param } from '@moostjs/event-cli'

@Controller('release')
export class ReleaseController {
  @Cli('list')
  list() {
    return ['1.0.0', '1.1.0']
  }

  @Cli('create/:version')
  create(@Param('version') version: string) {
    return `Created release ${version}`
  }
}
```

```ts
// src/main.ts
import { CliApp } from '@moostjs/event-cli'
import { ReleaseController } from './release.controller'

new CliApp().controllers(ReleaseController).useHelp({ name: 'my-cli' }).start()
```

```bash
my-cli release list
my-cli release create 1.2.0
```

`@Controller()` without a prefix puts the commands directly under the name of the program. `.controllers()` takes several classes, and all other forms of [`registerControllers()`](/moost/controllers).

`my-cli release` alone shows the commands of the group:

```txt
ERROR: Wrong command, did you mean:
  $ my-cli release create
  $ my-cli release list
```

## Groups inside groups

`@ImportController()` puts one controller below another. Import it from `moost`.

```ts
// src/remote.controller.ts
import { Cli, Controller, Param } from '@moostjs/event-cli'
import { ImportController } from 'moost'

@Controller('add')
export class RemoteAddController {
  @Cli(':name/:url')
  add(@Param('name') name: string, @Param('url') url: string) {
    return `Added ${name}: ${url}`
  }
}

@Controller('remote')
@ImportController(RemoteAddController)
export class RemoteController {
  @Cli('list')
  list() {
    return 'origin'
  }
}
```

Register only the outer class, `RemoteController`. The command is made of all prefixes and the path of the method:

| Outer prefix | Inner prefix | `@Cli()` | Command |
|---|---|---|---|
| `remote` | | `list` | `my-cli remote list` |
| `remote` | `add` | `:name/:url` | `my-cli remote add origin https://example.com/repo.git` |

More about nesting, and about one class used in several places, is on the page [Controllers](/moost/controllers).

## Services

A controller gets services through its constructor, as everywhere in Moost. See [Dependency Injection](/moost/di/).

## Next steps

- [Help](/cliapp/help): describe commands and options
- [Guards and errors](/cliapp/interceptors): rules for a whole group
