# Test a Command

There are two kinds of tests: call the method of a controller, or run the whole program.

## Call the method

A controller is a normal class. If it needs nothing from the running command, create it and call the method:

```ts
// src/deploy.controller.ts
import { Cli, CliOption, Controller, Param } from '@moostjs/event-cli'

@Controller()
export class DeployController {
  @Cli('deploy/:env')
  deploy(@Param('env') env: string, @CliOption('dry-run') dryRun: boolean) {
    if (env === 'mars') throw new Error(`Unknown environment: ${env}`)
    return dryRun ? `Would deploy to ${env}` : `Deploying to ${env}...`
  }
}
```

```ts
// src/deploy.controller.spec.ts
import { expect, it } from 'vitest'
import { DeployController } from './deploy.controller'

it('only shows what would happen', () => {
  expect(new DeployController().deploy('staging', true)).toBe('Would deploy to staging')
})
```

This is fast, but it does not check the decorators: the name of the command, its options, guards and pipes. How to replace services is explained in [Testing](/moost/testing).

## Run the program

Build the app, start it as a user would, and compare the output and the exit code:

```ts
// test/cli.spec.ts
import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

function run(...args: string[]) {
  return spawnSync(process.execPath, ['dist/main.js', ...args], { encoding: 'utf8' })
}

it('deploys', () => {
  const { stdout, status } = run('deploy', 'staging', '--dry-run')
  expect(stdout).toBe('Would deploy to staging\n')
  expect(status).toBe(0)
})

it('fails for an unknown environment', () => {
  const { stderr, status } = run('deploy', 'mars')
  expect(stderr).toMatch(/Unknown environment: mars/)
  expect(status).toBe(1)
})
```

```bash
npm install -D vitest @types/node
npm run build && npx vitest run
```

- Results are in `stdout`, errors in `stderr`.
- `ERROR:` and the help texts contain color codes, also when nobody sees them. Compare a part of the text with a pattern, or turn the colors of the help off with `useHelp({ colors: false })`.

## Next steps

- [Testing](/moost/testing): services, several apps in one process
- [Exit codes](/cliapp/interceptors#exit-codes)
