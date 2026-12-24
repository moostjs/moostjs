// oxlint-disable max-classes-per-file -- one isolated controller per test case
import { clearGlobalWooks, Controller, Moost, Param } from 'moost'
import type { TMoostAdapter } from 'moost'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Cli, CliGlobalOption, CliOption } from './decorators'
import { MoostCli } from './event-cli'

const noop = () => {}
const logger = { log: noop, info: noop, debug: noop, trace: noop, warn: noop, error: noop }

describe('MoostCli', () => {
  const argv = process.argv
  beforeEach(() => {
    clearGlobalWooks()
    vi.spyOn(console, 'log').mockImplementation(noop)
  })
  afterEach(() => {
    process.argv = argv
    vi.restoreAllMocks()
  })

  it('runs the command after every adapter is initialized, whatever the order', async () => {
    process.argv = ['node', 'app', 'run']
    const seen: string[] = []
    let ready = false
    const other: TMoostAdapter<unknown> = {
      name: 'other',
      bindHandler: noop,
      async onInit() {
        await new Promise((resolve) => setTimeout(resolve, 5))
        ready = true
      },
    }

    @Controller()
    class Commands {
      @Cli('run')
      run() {
        seen.push(ready ? 'ready' : 'not ready')
        return 'done'
      }
    }

    const app = new Moost({ logger })
    app.adapter(new MoostCli({ wooksCli: { logger } }))
    app.adapter(other)
    app.registerControllers(Commands)
    await app.init()
    expect(seen).toEqual(['ready'])
  })

  it('a global option without a type leaves a boolean flag boolean', async () => {
    process.argv = ['node', 'app', 'greet', '--verbose', 'Bob']
    const greeted: unknown[] = []
    const onUnknownCommand = vi.fn()

    @Controller()
    @CliGlobalOption({ keys: ['verbose', 'v'], description: 'more output' })
    class Commands {
      @Cli('greet/:name')
      greet(@Param('name') name: string) {
        greeted.push(name)
        return 'ok'
      }

      @Cli('other')
      other(@CliOption('verbose', 'v') verbose: boolean) {
        return `verbose: ${verbose}`
      }
    }

    const app = new Moost({ logger })
    app.adapter(new MoostCli({ wooksCli: { logger, onUnknownCommand } }))
    app.registerControllers(Commands)
    await app.init()
    expect(onUnknownCommand).not.toHaveBeenCalled()
    expect(greeted).toEqual(['Bob'])
  })

  it('an error thrown in an async onUnknownCommand reaches onError', async () => {
    process.argv = ['node', 'app', 'nothing']
    const error = new Error('did you mean …')
    const onError = vi.fn()
    const onUnknownCommand = async () => {
      throw error
    }
    const app = new Moost({ logger })
    app.adapter(new MoostCli({ wooksCli: { logger, onError, onUnknownCommand } }))
    await app.init()
    await vi.waitFor(() => expect(onError).toHaveBeenCalledExactlyOnceWith(error))
  })
})
