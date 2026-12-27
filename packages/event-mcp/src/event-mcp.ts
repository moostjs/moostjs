import type { MoostHttp } from '@moostjs/event-http'
import { createProvideRegistry } from '@prostojs/infact'
import { createMcpApp, WooksMcp } from '@wooksjs/event-mcp'
import type { TMcpPromptOptions, TMcpToolOptions, ToolAnnotations } from '@wooksjs/event-mcp'
import type { Moost, TMoostAdapter, TMoostAdapterOptions } from 'moost'
import { defineMoostEventHandler, getMoostMate, MOOST_ADAPTER_BRAND } from 'moost'

import { MCP_INPUT, MCP_PROMPT } from './decorators'
import { readModel, resultChecker, validationText } from './model'
import type { TMcpHandlerMeta, TMoostMcpOptions } from './types'

const LOGGER_TITLE = 'moost-mcp'

/** An assistant leaves an optional field out: "or null" in each schema would only be longer. */
const INPUT_SCHEMA = { optionalNull: false }

const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false }

interface TBound<T> {
  /** The controller and the method, for messages. */
  where: string
  options: T
  handler: () => unknown
}

/**
 * ## Moost MCP Adapter
 *
 * Offers methods of controllers to AI assistants as tools and prompts, over the HTTP server of the
 * app.
 *
 * ```ts
 * │  import { buildJsonSchema } from '@atscript/typescript/utils'
 * │  import { MoostHttp } from '@moostjs/event-http'
 * │  import { MoostMcp } from '@moostjs/event-mcp'
 * │
 * │  const app = new Moost()
 * │  app.adapter(new MoostHttp()).listen(3000)
 * │  app.adapter(new MoostMcp({ name: 'Vet practice', jsonSchema: buildJsonSchema }))
 * │  app.registerControllers(AnimalTools) // and a method with `@Mcp()`
 * │  await app.init()
 * ```
 */
export class MoostMcp implements TMoostAdapter<TMcpHandlerMeta> {
  /** Names this adapter for DI independently of class identity (see `MOOST_ADAPTER_BRAND`). */
  static readonly [MOOST_ADAPTER_BRAND] = '@moostjs/event-mcp/MoostMcp'

  public readonly name = 'mcp'

  protected mcpApp?: WooksMcp

  private readonly tools = new Map<string, TBound<TMcpToolOptions>>()

  private readonly prompts = new Map<string, TBound<TMcpPromptOptions>>()

  constructor(protected opts: TMoostMcpOptions) {}

  /** The Wooks app with the tools and prompts. It exists once the app is initialized. */
  public getMcpApp(): WooksMcp {
    if (!this.mcpApp) {
      throw new Error('[moost-mcp] The tools are ready after app.init()')
    }
    return this.mcpApp
  }

  /**
   * Answers the current HTTP request. `@Mcp()` calls it; call it yourself only where the decorator
   * does not fit.
   */
  public handle(): Promise<Response> {
    return this.getMcpApp().handle()
  }

  onInit(moost: Moost) {
    const http = moost['adapters'].find(({ name }) => name === 'http') as MoostHttp | undefined
    if (!http) {
      throw new Error(
        '[moost-mcp] MoostMcp serves its tools over HTTP: attach MoostHttp to the app too',
      )
    }
    const { errorText, ...opts } = this.opts
    this.mcpApp = createMcpApp(
      { ...opts, errorText: (error) => errorText?.(error) ?? validationText(error) },
      http.getHttpApp(),
    )
    for (const [name, { options, handler }] of this.tools) {
      this.mcpApp.tool(name, options, handler)
    }
    for (const [name, { options, handler }] of this.prompts) {
      this.mcpApp.prompt(name, options, handler)
    }
  }

  getProvideRegistry() {
    return createProvideRegistry(
      [WooksMcp, () => this.getMcpApp()],
      ['WooksMcp', () => this.getMcpApp()],
    )
  }

  bindHandler<T extends object = object>(opts: TMoostAdapterOptions<TMcpHandlerMeta, T>): void {
    for (const handler of opts.handlers) {
      const isPrompt = handler.type === MCP_PROMPT
      if (handler.type !== 'MCP' && !isPrompt) {
        continue
      }
      const name = handler.path || String(opts.method)
      const where = `${opts.controllerName}.${String(opts.method)}()`
      const other = (isPrompt ? this.prompts : this.tools).get(name)
      if (other) {
        const kind = isPrompt ? 'prompts' : 'tools'
        throw new Error(
          `[moost-mcp] Two ${kind} have the name "${name}": ${other.where} and ${where}`,
        )
      }
      if ('visible' in handler && typeof handler.visible !== 'function') {
        throw new Error(`[moost-mcp] ${where}: visible must be a function`)
      }
      const run = defineMoostEventHandler({
        loggerTitle: LOGGER_TITLE,
        getIterceptorHandler: opts.getIterceptorHandler,
        getControllerInstance: opts.getInstance,
        controllerMethod: opts.method,
        controllerName: opts.controllerName,
        resolveArgs: opts.resolveArgs,
        // a tool may have the same name: no name has a colon
        targetPath: isPrompt ? `prompt:${name}` : name,
        controllerPrefix: opts.prefix,
        handlerType: handler.type,
        throwErrorResponse: true,
      })
      if (isPrompt) {
        this.prompts.set(name, { where, options: describePrompt(opts, handler), handler: run })
      } else {
        this.tools.set(name, { where, ...this.describeTool(name, where, opts, handler, run) })
      }

      opts.logHandler(`${__DYE_CYAN__}(${handler.type})${__DYE_GREEN__}${name}`)
      opts.register(handler, name, [])
    }
  }

  private describeTool<T extends object>(
    name: string,
    where: string,
    { fakeInstance, method }: TMoostAdapterOptions<TMcpHandlerMeta, T>,
    handler: TMcpHandlerMeta,
    run: () => unknown,
  ): Omit<TBound<TMcpToolOptions>, 'where'> {
    const { jsonSchema, requireScope } = this.opts
    const meta = getMoostMate().read(fakeInstance, method as string)
    const param = meta?.params?.find(({ paramSource }) => paramSource === MCP_INPUT)
    const input =
      param && readModel(param.type, jsonSchema, `${where}: the type of @McpInput()`, INPUT_SCHEMA)
    // by its key: `undefined`, from a circular import for example, must not switch the check off
    const output =
      'output' in handler ? readModel(handler.output, jsonSchema, `${where}: output`) : undefined
    const { scope } = handler
    if ('scope' in handler && !(scope && requireScope)) {
      const missing = scope ? 'MoostMcp needs the option "requireScope"' : 'it must be a text'
      throw new Error(`[moost-mcp] ${where} has a scope: ${missing}`)
    }
    const check = output && resultChecker(output.model, name)
    const fromModel = (key: string) => input?.model.metadata.get(key) as string | undefined
    const annotations: ToolAnnotations = {
      readOnlyHint: handler.readOnly,
      destructiveHint: handler.destructive,
      idempotentHint: handler.idempotent,
      openWorldHint: handler.openWorld ?? this.opts.openWorld,
    }
    return {
      options: {
        title: handler.title ?? meta?.label ?? fromModel('meta.label'),
        description: handler.description ?? meta?.description ?? fromModel('meta.description'),
        inputSchema: input?.schema ?? NO_INPUT,
        outputSchema: output?.schema,
        annotations,
        _meta: handler._meta,
        visible: handler.visible,
        authorize: scope && requireScope ? () => requireScope(scope, name) : undefined,
      },
      handler: check ? async () => check(await run()) : run,
    }
  }
}

function describePrompt<T extends object>(
  { fakeInstance, method }: TMoostAdapterOptions<TMcpHandlerMeta, T>,
  handler: TMcpHandlerMeta,
): TMcpPromptOptions {
  const meta = getMoostMate().read(fakeInstance, method as string)
  return {
    title: handler.title ?? meta?.label,
    description: handler.description ?? meta?.description,
    visible: handler.visible,
  }
}
