// oxlint-disable max-classes-per-file -- one isolated controller per test case
import { useCliOptions, WooksCli } from '@wooksjs/event-cli'
import { defineEventKind } from '@wooksjs/event-core'
import {
  clearGlobalWooks,
  Controller,
  createEventContext,
  current,
  defineMoostEventHandler,
  getMoostMate,
  Moost,
  Param,
} from 'moost'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Cli, CliGlobalOption, CliOption } from './decorators'
import type { TMoostCliOpts } from './event-cli'
import { MoostCli } from './event-cli'
import { cliHelpInterceptor } from './interceptors'
import { helpOptionKeys } from './interceptors/help.interceptor'
import { CliApp } from './quick-cli'

const noop = () => {}
const logger = { log: noop, info: noop, debug: noop, trace: noop, warn: noop, error: noop }

const argv = process.argv
let printed: string

beforeEach(() => {
  clearGlobalWooks()
  helpOptionKeys.clear()
  printed = ''
  vi.spyOn(console, 'log').mockImplementation(noop)
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
    printed += String(text)
    return true
  })
})
afterEach(() => {
  process.argv = argv
  vi.restoreAllMocks()
})

/** Runs `args` as the command line of an app with this controller. */
async function run(
  controller: Function,
  args: string[],
  { help, ...opts }: TMoostCliOpts & { help?: Parameters<typeof cliHelpInterceptor>[0] } = {},
) {
  process.argv = ['node', 'my-cli', ...args]
  const onUnknownCommand = vi.fn()
  const onError = vi.fn()
  const app = new Moost({ logger })
  app.adapter(new MoostCli({ wooksCli: { logger, onUnknownCommand, onError }, ...opts }))
  if (help) {
    app.applyGlobalInterceptors(cliHelpInterceptor({ colors: false, ...help }))
  }
  app.registerControllers(controller)
  await app.init()
  await new Promise((resolve) => setTimeout(resolve, 5))
  return { onUnknownCommand, onError }
}

describe('option values', () => {
  let seen: unknown[]
  beforeEach(() => {
    seen = []
  })

  @Controller()
  class Commands {
    @Cli('text')
    text(@CliOption('id', 'i') id: string) {
      seen.push(id)
    }

    @Cli('number')
    number(@CliOption('port') port: number, @CliOption('verbose', 'v') verbose: boolean) {
      seen.push(port, verbose)
    }

    @Cli('untyped')
    untyped() {
      const { global, unknown } = useCliOptions()
      seen.push(global, unknown)
    }
  }

  it('a string option arrives as typed by the user', async () => {
    await run(Commands, ['text', '--id', '007'])
    clearGlobalWooks()
    await run(Commands, ['text', '--id=1e5'])
    clearGlobalWooks()
    await run(Commands, ['text', '-i', '0x10'])
    expect(seen).toEqual(['007', '1e5', '0x10'])
  })

  it('a repeated string option is a list of strings', async () => {
    await run(Commands, ['text', '--id', '01', '--id', '02'])
    expect(seen).toEqual([['01', '02']])
  })

  it('an Atscript string or boolean type is parsed as `string` / `boolean`', async () => {
    const as = (designType: string) =>
      class {
        static __is_atscript_annotated_type = true
        static type = { kind: '', designType }
      }
    const OrderId = as('string')
    const Force = as('boolean')
    const Port = as('number')

    @Controller()
    class Orders {
      @Cli('order/:name')
      order(
        @Param('name') name: string,
        @CliOption('id') id: InstanceType<typeof OrderId>,
        @CliOption('force') force: InstanceType<typeof Force>,
        @CliOption('port') port: InstanceType<typeof Port>,
      ) {
        seen.push(name, id, force, port)
      }
    }
    // what the compiler emits for types imported from an `.as` file
    const params = getMoostMate().read(Orders.prototype, 'order')!.params
    ;[OrderId, Force, Port].forEach((type, i) => (params[i + 1].type = type))

    await run(Orders, ['--force', 'order', 'x', '--id', '007', '--port', '80'])
    expect(seen).toEqual(['x', '007', true, 80])
  })

  it('--no-x and --x=false turn an option off', async () => {
    await run(Commands, ['number', '--port', '80', '--no-verbose'])
    clearGlobalWooks()
    await run(Commands, ['number', '--port', '80', '--verbose=false'])
    clearGlobalWooks()
    await run(Commands, ['text', '--no-id'])
    expect(seen).toEqual([80, false, 80, false, false])
  })

  it('options without a declared type are parsed by their value', async () => {
    await run(Commands, ['untyped', '--global', '01', '--unknown', '02'], {
      globalCliOptions: [{ keys: ['global'] }],
    })
    expect(seen).toEqual([1, 2])
  })
})

describe('flags before the command', () => {
  let deployed: string[]
  beforeEach(() => {
    deployed = []
  })

  @Controller()
  class Commands {
    @Cli('deploy/:env')
    deploy(@Param('env') env: string) {
      deployed.push(env)
    }
  }

  it.each([
    [['--help', 'deploy', 'prod'], {}, undefined],
    [['--help', 'deploy'], {}, undefined],
    [['-h', 'deploy', 'prod'], { helpOptions: ['help', 'h'] }, undefined],
    [['-h', 'deploy', 'prod'], {}, [{ keys: ['help', 'h'] }]],
  ])('%j prints the help of the command', async (args, help, globalCliOptions) => {
    const { onUnknownCommand } = await run(Commands, args, { help, globalCliOptions })
    expect(onUnknownCommand).not.toHaveBeenCalled()
    expect(printed).toContain('$ my-cli deploy <env>')
    expect(deployed).toEqual([])
  })

  it('a help key that a command declares with another type keeps that type', async () => {
    const hosts: string[] = []
    @Controller()
    class Ping {
      @Cli('ping')
      ping(@CliOption('host', 'h') host: string) {
        hosts.push(host)
      }
    }
    await run(Ping, ['ping', '-h', 'localhost'], { help: { helpOptions: ['help', 'h'] } })
    expect(hosts).toEqual(['localhost'])
  })

  it('@CliGlobalOption takes a type', async () => {
    @Controller()
    @CliGlobalOption({ keys: ['verbose', 'v'], type: Boolean })
    class WithFlag extends Commands {
      @Cli('stage/:env')
      stage(@Param('env') env: string) {
        deployed.push(env)
      }
    }
    await run(WithFlag, ['--verbose', 'stage', 'prod'])
    expect(deployed).toEqual(['prod'])
  })
})

describe('help without a command', () => {
  @Controller()
  class Commands {
    @Cli('deploy')
    deploy() {}
  }

  it.each([['--help'], ['-h']])(
    '%s with { keys: [help, h] } prints the root help',
    async (flag) => {
      const { onUnknownCommand } = await run(Commands, [flag], {
        help: { lookupLevel: 3 },
        globalCliOptions: [{ keys: ['help', 'h'] }],
      })
      expect(printed).toContain('$ my-cli deploy')
      expect(onUnknownCommand).not.toHaveBeenCalled()
    },
  )

  it('-h stays free for the option of a command', async () => {
    const hosts: string[] = []
    @Controller()
    class Ping {
      @Cli('ping')
      ping(@CliOption('host', 'h') host: string) {
        hosts.push(host)
      }
    }
    await run(Ping, ['ping', '-h', 'localhost'], {
      help: {},
      globalCliOptions: [{ keys: ['help', 'h'] }],
    })
    expect(hosts).toEqual(['localhost'])
  })

  it('CliApp.useHelp() takes helpOptions', async () => {
    process.argv = ['node', 'my-cli', '--usage']
    await new CliApp()
      .controllers(Commands)
      .useHelp({ colors: false, helpOptions: ['usage'] })
      .start()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(printed).toContain('$ my-cli deploy')
  })
})

describe('other events of an app with a CLI', () => {
  it('are left alone by the help interceptor', async () => {
    const app = new Moost({ logger })
    app.applyGlobalInterceptors(cliHelpInterceptor({ lookupLevel: 3 }))
    await app.init()
    const notFound = defineMoostEventHandler({
      loggerTitle: 'test',
      getIterceptorHandler: () => app.getGlobalInterceptorHandler(),
      getControllerInstance: () => app,
      callControllerMethod: () => 'not found',
      targetPath: '',
      handlerType: '__SYSTEM__',
    })
    const respond = () => createEventContext({ logger }, defineEventKind('http', {}), {}, notFound)
    expect(await respond()).toBe('not found')

    // also when a command started it
    process.argv = ['node', 'my-cli', 'serve', '--help']
    const cli = new WooksCli({ logger })
    let answer: unknown
    cli.cli('serve', async () => {
      const parent = current()
      answer = await createEventContext(
        { logger, parent },
        defineEventKind('http', {}),
        {},
        notFound,
      )
    })
    await cli.run()
    expect(answer).toBe('not found')
    expect(printed).toBe('')
  })
})

describe('an own WooksCli instance', () => {
  @Controller()
  class Commands {
    @Cli('deploy')
    deploy() {}
  }

  it('keeps root help and command suggestions', async () => {
    await run(Commands, ['--help'], { help: {}, wooksCli: new WooksCli() })
    expect(printed).toContain('$ my-cli deploy')

    clearGlobalWooks()
    const onError = vi.fn()
    await run(Commands, ['depl'], {
      help: { lookupLevel: 3 },
      wooksCli: new WooksCli({ onError }),
    })
    expect(onError.mock.calls[0][0].message).toContain('did you mean')
  })

  it('keeps its own onNotFound', async () => {
    const onNotFound = vi.fn(() => 'mine')
    await run(Commands, ['nope'], { help: {}, wooksCli: new WooksCli({ onNotFound }) })
    expect(onNotFound).toHaveBeenCalledTimes(1)
  })
})
