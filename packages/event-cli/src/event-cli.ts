import type { TWooksCliOptions } from '@wooksjs/event-cli'
import { cliKind, createCliApp, WooksCli } from '@wooksjs/event-cli'
import { current } from '@wooksjs/event-core'
import type {
  Moost,
  TFunction,
  TMoostAdapter,
  TMoostAdapterOptions,
  TMoostParamsMetadata,
} from 'moost'
import {
  claimWooks,
  defineMoostEventHandler,
  MOOST_ADAPTER_BRAND,
  setInfactLoggingOptions,
} from 'moost'
import type { TCliClassMeta } from './meta-types'
import { getCliMate } from './meta-types'

/** Handler metadata for CLI events, carrying the command path. */
export interface TCliHandlerMeta {
  path: string
}

/** Configuration options for the MoostCli adapter. */
export interface TMoostCliOpts {
  /**
   * WooksCli options or instance
   */
  wooksCli?: WooksCli | TWooksCliOptions
  /**
   * more internal logs are printed when true
   */
  debug?: boolean
  /**
   * Array of cli options applicable to every cli command
   */
  globalCliOptions?: { keys: string[]; description?: string; type?: TFunction }[]
}

const LOGGER_TITLE = 'moost-cli'

/**
 * ## Moost Cli Adapter
 *
 * Moost Adapter for CLI events
 *
 * ```ts
 * │  // Quick example
 * │  import { MoostCli, Cli, CliOption, cliHelpInterceptor } from '@moostjs/event-cli'
 * │  import { Moost, Param } from 'moost'
 * │
 * │  class MyApp extends Moost {
 * │      @Cli('command/:arg')
 * │      command(
 * │         @Param('arg')
 * │         arg: string,
 * │         @CliOption('test', 't')
 * │         test: boolean,
 * │      ) {
 * │          return `command run with flag arg=${ arg }, test=${ test }`
 * │      }
 * │  }
 * │
 * │  const app = new MyApp()
 * │  app.applyGlobalInterceptors(cliHelpInterceptor())
 * │
 * │  const cli = new MoostCli()
 * │  app.adapter(cli)
 * │  app.init()
 * ```
 */
export class MoostCli implements TMoostAdapter<TCliHandlerMeta> {
  /** Names this adapter for DI independently of class identity (see `MOOST_ADAPTER_BRAND`). */
  static readonly [MOOST_ADAPTER_BRAND] = '@moostjs/event-cli/MoostCli'

  public readonly name = 'cli'

  protected cliApp: WooksCli

  /** No `WooksCli` was passed in: the one created routes through the global Wooks. */
  private readonly createdApp: boolean

  protected optionTypes: Record<string, TFunction[]> = {}

  constructor(protected opts?: TMoostCliOpts) {
    const cliAppOpts = opts?.wooksCli
    this.createdApp = !(cliAppOpts instanceof WooksCli)
    if (cliAppOpts && cliAppOpts instanceof WooksCli) {
      this.cliApp = cliAppOpts
    } else if (cliAppOpts) {
      this.cliApp = createCliApp({
        ...cliAppOpts,
        onNotFound: this.onNotFound.bind(this),
      })
    } else {
      this.cliApp = createCliApp({
        onNotFound: this.onNotFound.bind(this),
      })
    }
    if (!opts?.debug) {
      setInfactLoggingOptions({
        newInstance: false,
        error: false,
        warn: false,
      })
    }
  }

  async onNotFound() {
    const pathParams = current().get(cliKind.keys.pathParams) || []
    const response = await defineMoostEventHandler({
      loggerTitle: LOGGER_TITLE,
      getIterceptorHandler: () => this.moost?.getGlobalInterceptorHandler(),
      getControllerInstance: () => this.moost,
      callControllerMethod: () => undefined,
      logErrors: this.opts?.debug,
      targetPath: '',
      handlerType: '__SYSTEM__',
    })()
    if (response === undefined) {
      this.cliApp.onUnknownCommand(pathParams)
    }
    return response
  }

  protected moost?: Moost

  onInit(moost: Moost) {
    this.moost = moost
    // warns when another app already routes through the same (by default the global) Wooks
    claimWooks(moost, this.cliApp.getWooks(), this.name, { created: this.createdApp })
  }

  /** Runs the command: after every adapter's `onInit`, so a command can use any of them. */
  onReady() {
    const boolean = Object.entries(this.optionTypes)
      .filter(([_key, val]) => val.length === 1 && val[0] === Boolean)
      .map(([key, _val]) => key)
    void this.cliApp.run(undefined, {
      boolean,
    })
  }

  bindHandler<T extends object = object>(opts: TMoostAdapterOptions<TCliHandlerMeta, T>): void {
    let fn
    for (const handler of opts.handlers) {
      if (handler.type !== 'CLI') {
        continue
      }
      const path =
        typeof handler.path === 'string'
          ? handler.path
          : typeof opts.method === 'string'
            ? opts.method
            : ''
      const prefix = opts.prefix.replaceAll(/\s+/g, '/') || ''
      const makePath = (p: string) =>
        `${prefix}/${p}`
          .replaceAll(/\/\/+/g, '/')
          // avoid interpreting "cmd:tail" as "cmd/:tail"
          .replaceAll(/\/\\:/g, '\\:')
          .replaceAll(/^\/+/g, '')

      const targetPath = makePath(path)

      fn = defineMoostEventHandler({
        loggerTitle: LOGGER_TITLE,
        getIterceptorHandler: opts.getIterceptorHandler,
        getControllerInstance: opts.getInstance,
        controllerMethod: opts.method,
        controllerName: opts.controllerName,
        resolveArgs: opts.resolveArgs,
        logErrors: this.opts?.debug,
        targetPath,
        controllerPrefix: opts.prefix,
        handlerType: handler.type,
      })

      const meta = getCliMate().read(opts.fakeInstance, opts.method as string)
      const classMeta = getCliMate().read(opts.fakeInstance)
      const cliOptions = new Map<
        string,
        { keys: string[]; description?: string; type?: TFunction; value?: string }
      >()
      ;[
        ...(this.opts?.globalCliOptions?.length ? this.opts.globalCliOptions : []),
        ...(classMeta?.cliOptions || []),
        ...(meta?.params
          ? meta.params
              .filter((param: TCliClassMeta) => param.cliOptionsKeys?.length)
              .map((param: TCliClassMeta & TMoostParamsMetadata) => ({
                keys: param.cliOptionsKeys!,
                value: typeof param.value === 'string' ? param.value : '',
                description: param.description || '',
                type: param.type,
              }))
          : []),
      ].forEach((o) => cliOptions.set(o.keys[0], o))

      const aliases = []
      if (meta?.cliAliases) {
        for (const alias of meta.cliAliases) {
          const targetPath = makePath(alias)
          aliases.push(targetPath)
        }
      }

      const cliOptionsArray = Array.from(cliOptions.values())
      cliOptionsArray.forEach((o) => {
        for (const key of o.keys) {
          if (!this.optionTypes[key]) {
            this.optionTypes[key] = []
          }
          if (o.type && !this.optionTypes[key].includes(o.type)) {
            this.optionTypes[key].push(o.type)
          }
        }
      })

      const args: Record<string, string> = {}
      meta?.params
        .filter((p) => p.paramSource === 'ROUTE' && p.description)
        .forEach((p) => (args[p.paramName!] = p.description!))

      const routerBinding = this.cliApp.cli(targetPath, {
        description: meta?.description || '',
        options: cliOptionsArray,
        args,
        aliases,
        examples: meta?.cliExamples || [],
        handler: fn,
        onRegister: (path, aliasType, route) => {
          opts.register(handler, path, route?.getArgs() || routerBinding.getArgs())
          if (this.opts?.debug) {
            opts.logHandler(`${__DYE_CYAN__}(${aliasTypes[aliasType]})${__DYE_GREEN__}${path}`)
          }
        },
      })
      opts.register(handler, targetPath, routerBinding.getArgs())
    }
  }
}

const aliasTypes = ['CLI', 'CLI-alias', 'CLI-alias*', 'CLI-alias*']
