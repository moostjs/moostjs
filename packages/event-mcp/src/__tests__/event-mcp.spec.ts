import { readFile } from 'fs/promises'
import { inspect } from 'util'

import {
  All,
  Authenticate,
  Body,
  BodySizeLimit,
  defineAuthGuard,
  Header,
  HttpError,
} from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import {
  Controller,
  current,
  defineAfterInterceptor,
  defineBeforeInterceptor,
  defineInterceptor,
  Description,
  eventTypeKey,
  getHandlerPaths,
  getMoostMate,
  Inherit,
  Injectable,
  Intercept,
  Label,
  TInterceptorPriority,
  useLogger,
} from 'moost'
import { describe, expect, it, vi } from 'vitest'

import {
  Mcp,
  McpInput,
  McpPrompt,
  McpTool,
  McpToolError,
  mcpResult,
  MoostMcp,
  useMcpCall,
} from '..'
import { boot, callOf, connect, log, post, start, statusOf } from './app.artifacts'
import { buildJsonSchema, model } from './model.artifacts'

const FindAnimals = model(
  { name: 'string', limit: 'number?' },
  { 'meta.label': 'Find animals', 'meta.description': 'Finds animals by name.' },
)
const Animal = model({ id: 'number', name: 'string' })

const text = (value: string) => [{ type: 'text', text: value }]

/** Gives the first parameter of `methods` the type `type`, as `input: Model` does for a real model. */
function withInput<T extends Function>(controller: T, methods: string[], type: unknown): T {
  for (const method of methods) {
    getMoostMate().read(controller.prototype, method)!.params[0].type = type as never
  }
  return controller
}

describe.each(['2026-07-28', 'legacy'])('tools, protocol %s', (mode) => {
  it('describes a tool by its method and its model', async () => {
    @Controller('ignored')
    class Tools {
      @McpTool('find_animals', { readOnly: true, idempotent: true, _meta: { group: 'a' } })
      find(@McpInput() _input: any) {}

      @McpTool()
      @Label('From the method')
      @Description('Also from the method.')
      byMethod(@McpInput() _input: any) {}

      @McpTool({ title: 'From the options', description: 'Also.', output: Animal })
      @Label('From the method')
      byOptions() {}
    }
    const { url } = await start(withInput(Tools, ['find', 'byMethod'], FindAnimals))
    const client = await connect(url, mode)
    const { tools } = await client.listTools()

    expect(tools).toMatchObject([
      {
        name: 'find_animals',
        title: 'Find animals',
        description: 'Finds animals by name.',
        inputSchema: {
          type: 'object',
          properties: { name: { type: 'string' }, limit: { type: 'number' } },
          required: ['name'],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: true, idempotentHint: true },
        _meta: { group: 'a' },
      },
      { name: 'byMethod', title: 'From the method', description: 'Also from the method.' },
      {
        name: 'byOptions',
        title: 'From the options',
        description: 'Also.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        outputSchema: { type: 'object', required: ['id', 'name'], additionalProperties: false },
      },
    ])
    expect(tools[0]).not.toHaveProperty('outputSchema')
  })

  it('hands an unexpected error to logError in place of the log', async () => {
    @Controller()
    class Tools {
      @McpTool()
      fail() {
        throw new RangeError('hunter2')
      }
    }
    const lines: string[] = []
    const { url } = await start(Tools, {
      logError: (error, message) => {
        lines.push(`${message}: ${(error as Error).name}`)
      },
    })
    const client = await connect(url, mode)
    const { content } = await client.callTool({ name: 'fail' })
    expect(content).toEqual(text('Internal error'))
    expect(lines).toEqual(['Uncaught error in the tool "fail": RangeError'])
    expect(log.error).not.toHaveBeenCalled()
  })

  it('writes a tuple as JSON Schema 2020-12 does, so that a client takes the tool', async () => {
    const number = { type: 'number' }
    // what buildJsonSchema of Atscript writes for `lines: [number, number]`
    const tuple = {
      type: 'array',
      items: [number, number],
      additionalItems: false,
      minItems: 2,
      maxItems: 2,
    }
    const jsonSchema = () => ({
      type: 'object',
      properties: { lines: tuple, more: { type: 'array', items: tuple }, items: number },
    })
    @Controller()
    class Tools {
      @McpTool({ output: Animal })
      find(@McpInput() _input: any) {
        return { id: 1, name: 'Rex' }
      }
    }
    const { url } = await start(withInput(Tools, ['find'], FindAnimals), { jsonSchema })
    const client = await connect(url, mode)
    const { tools } = await client.listTools()
    const [tool] = tools
    const written = {
      type: 'array',
      prefixItems: [number, number],
      items: false,
      minItems: 2,
      maxItems: 2,
    }
    const properties = { lines: written, more: { type: 'array', items: written }, items: number }
    expect(tool.inputSchema.properties).toEqual(properties)
    expect(tool.outputSchema?.properties).toEqual(properties)
    // the client reads the schema of the output here
    const { structuredContent } = await client.callTool({ name: 'find', arguments: { name: 'x' } })
    expect(structuredContent).toEqual({ id: 1, name: 'Rex' })
  })

  it('has openWorld for all tools, and a tool that says otherwise', async () => {
    @Controller()
    class Tools {
      @McpTool()
      own() {}

      @McpTool({ openWorld: true })
      web() {}
    }
    const { url } = await start(Tools, { openWorld: false })
    const client = await connect(url, mode)
    const { tools } = await client.listTools()
    expect(tools.map(({ name, annotations }) => [name, annotations?.openWorldHint])).toEqual([
      ['own', false],
      ['web', true],
    ])
  })

  it('passes the checked input, and tells the assistant what is wrong with it', async () => {
    const seen = vi.fn()
    @Controller()
    class Tools {
      @McpTool()
      find(@McpInput() input: any) {
        seen(input)
        return { found: input.name }
      }
    }
    const { url } = await start(withInput(Tools, ['find'], FindAnimals))
    const client = await connect(url, mode)
    const call = (args?: Record<string, unknown>) =>
      client.callTool({ name: 'find', arguments: args })

    expect(await call({ name: 'Rex' })).toMatchObject({ structuredContent: { found: 'Rex' } })
    expect(seen).toHaveBeenCalledTimes(1)
    const wrong = await call({ name: 5, limit: 'x', extra: 1 })
    expect(wrong).toMatchObject({
      isError: true,
      content: text(
        'name: Expected string, got number\nlimit: Expected number, got string\n' +
          'extra: Unexpected property',
      ),
    })
    expect(await call()).toMatchObject({ isError: true })
    expect(seen).toHaveBeenCalledTimes(1)
    expect(log.error).not.toHaveBeenCalled()
  })

  it('checks the result and leaves out what is not declared', async () => {
    const row = { id: 1, name: 'Rex', secret: 'hunter2' }
    @Controller()
    class Tools {
      @McpTool({ output: Animal })
      good() {
        return row
      }

      @McpTool({ output: Animal })
      async bad() {
        return { id: 'hunter2', name: 'Rex' }
      }

      @McpTool({ output: Animal })
      nothing() {}

      @McpTool({ output: Animal })
      ready() {
        return mcpResult({ content: text('as is') as never, structuredContent: { any: 1 } })
      }
    }
    const { url } = await start(Tools)
    const client = await connect(url, mode)

    const good = await client.callTool({ name: 'good' })
    expect(good.structuredContent).toEqual({ id: 1, name: 'Rex' })
    expect(JSON.stringify(good)).not.toContain('hunter2')
    expect(row.secret).toBe('hunter2')
    expect(await client.callTool({ name: 'ready' })).toMatchObject({ content: text('as is') })
    expect(log.error).not.toHaveBeenCalled()

    for (const name of ['bad', 'nothing']) {
      log.error.mockClear()
      expect(await client.callTool({ name })).toMatchObject({
        isError: true,
        content: text('Internal error'),
      })
      expect(log.error).toHaveBeenCalledTimes(1)
      const [, error] = log.error.mock.calls[0]
      expect(error.name).toBe('McpResultError')
      expect(String(error)).toMatch(name === 'bad' ? /"bad".*: id/ : /"nothing"/)
      expect(inspect(error)).not.toContain('hunter2')
    }
  })

  it('runs interceptors, controllers per event and parallel calls apart', async () => {
    let created = 0
    let waiting = 0
    let release!: () => void
    const everybody = new Promise<void>((resolve) => {
      release = resolve
    })
    const events: string[] = []
    @Injectable('FOR_EVENT')
    class State {
      id = ++created
      input?: string
    }
    @Injectable('FOR_EVENT')
    @Controller()
    class Tools {
      constructor(private state: State) {}

      @McpTool()
      @Intercept(
        defineAfterInterceptor((response, reply) => {
          reply({ ...(response as object), changed: true })
        }),
      )
      async work() {
        this.state.input = String(useMcpCall().input.n)
        if (++waiting === 4) {
          release()
        }
        await everybody
        return { state: this.state.id, input: this.state.input, n: useMcpCall().input.n }
      }
    }
    const { url } = await start(Tools, {
      setup: (app) =>
        app.applyGlobalInterceptors(
          defineBeforeInterceptor(() => {
            events.push(current().get(eventTypeKey))
            useLogger('app').debug('intercepted')
          }),
        ),
    })
    const clients = [await connect(url, mode), await connect(url, mode)]
    events.length = 0

    const results = await Promise.all(
      ['a', 'b', 'c', 'd'].map(async (n, i) => {
        const result = await clients[i % 2].callTool({ name: 'work', arguments: { n } })
        return result.structuredContent as Record<string, unknown>
      }),
    )

    expect(results.map(({ n, input, changed }) => [n, input, changed])).toEqual([
      ['a', 'a', true],
      ['b', 'b', true],
      ['c', 'c', true],
      ['d', 'd', true],
    ])
    expect(new Set(results.map(({ state }) => state)).size).toBe(4)
    expect(events.filter((kind) => kind === 'mcp')).toHaveLength(4)
    // (the older client also asks for a stream, with GET)
    expect(events.filter((kind) => kind === 'http').length).toBeGreaterThanOrEqual(4)
  })

  it('maps errors: those of the app, validation made to HTTP, and unexpected ones', async () => {
    class Refusal extends Error {}
    const errors = [{ path: 'name', message: 'Taken' }]
    @Controller()
    class Tools {
      @McpTool()
      own() {
        throw new McpToolError('Full', { code: 'FULL' })
      }

      @McpTool()
      http() {
        throw new HttpError(409, { message: 'Conflict of names', errors } as never)
      }

      @McpTool()
      custom() {
        throw new Refusal('no')
      }

      @McpTool()
      @Intercept(defineBeforeInterceptor((reply) => reply(new HttpError(403, 'Not for you')), 0))
      replied() {}

      @McpTool()
      files() {
        return Promise.any([readFile('/no/secret-a'), readFile('/no/secret-b')])
      }

      @McpTool()
      broken() {
        throw new HttpError(500, { message: 'x', errors } as never)
      }
    }
    const { url } = await start(Tools, {
      errorText: (error) => (error instanceof Refusal ? 'Refused' : undefined),
    })
    const client = await connect(url, mode)
    const contentOf = async (name: string) => {
      const { content } = await client.callTool({ name })
      return content
    }

    expect(await contentOf('own')).toEqual(text('FULL: Full'))
    expect(await contentOf('http')).toEqual(text('name: Taken'))
    expect(await contentOf('custom')).toEqual(text('Refused'))
    expect(await contentOf('replied')).toEqual(text('Not for you'))
    expect(log.error).not.toHaveBeenCalled()
    expect(await contentOf('broken')).toEqual(text('Internal error'))
    expect(log.error).toHaveBeenCalledTimes(1)
    // errors of Node have a path and a message, too
    expect(await contentOf('files')).toEqual(text('Internal error'))
    expect(log.error).toHaveBeenCalledTimes(2)
  })
})

describe.each(['2026-07-28', 'legacy'])('prompts, protocol %s', (mode) => {
  const message = (value: string) => ({ role: 'user', content: { type: 'text', text: value } })
  type TClient = Awaited<ReturnType<typeof connect>>
  const listOf = async (client: TClient) => {
    const { prompts } = await client.listPrompts()
    return prompts
  }
  const messagesOf = async (client: TClient, name: string) => {
    const { messages } = await client.getPrompt({ name })
    return messages
  }

  it('describes a prompt by its method, and answers with its text', async () => {
    @Injectable()
    class Practice {
      name = 'Vet practice'
    }
    @Controller('ignored')
    class Prompts {
      constructor(private practice: Practice) {}

      @McpPrompt('check_up', { title: 'Check-up', description: 'Plans it.' })
      @Label('From the method')
      async plan() {
        return `Plan a check-up at the ${this.practice.name}.`
      }

      @McpPrompt()
      @Label('From the method')
      @Description('Also from the method.')
      byMethod() {
        return 'text'
      }

      @McpPrompt({ description: 'Only for some.', visible: () => false })
      hidden() {
        return 'secret'
      }
    }
    const { url } = await start(Prompts)
    const client = await connect(url, mode)

    expect(await listOf(client)).toEqual([
      { name: 'check_up', title: 'Check-up', description: 'Plans it.' },
      { name: 'byMethod', title: 'From the method', description: 'Also from the method.' },
    ])
    expect(await messagesOf(client, 'check_up')).toEqual([
      message('Plan a check-up at the Vet practice.'),
    ])
    await expect(client.getPrompt({ name: 'hidden' })).rejects.toMatchObject({ code: -32602 })
  })

  it('runs interceptors, and keeps an unexpected error in the log', async () => {
    const events: unknown[] = []
    const ran = vi.fn(() => 'text')
    @Controller()
    class Prompts {
      @McpPrompt()
      @Intercept(
        defineBeforeInterceptor(() => {
          throw new HttpError(403, 'Not for you')
        }, TInterceptorPriority.GUARD),
      )
      guarded() {
        return ran()
      }

      @McpPrompt()
      @Intercept(defineAfterInterceptor((response, reply) => reply(`${response as string}!`)))
      changed() {
        return ran()
      }

      @McpPrompt()
      broken() {
        throw new Error('hunter2')
      }

      @McpPrompt()
      noText() {
        return { password: 'hunter2' }
      }
    }
    const { url } = await start(Prompts, {
      setup: (app) =>
        app.applyGlobalInterceptors(
          defineBeforeInterceptor(() => {
            events.push(current().get(eventTypeKey))
          }),
        ),
    })
    const client = await connect(url, mode)
    const errorOf = (name: string) => client.getPrompt({ name }).catch((error) => error)

    expect(await errorOf('guarded')).toMatchObject({ code: -32602, message: 'Not for you' })
    expect(ran).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()

    events.length = 0
    expect(await messagesOf(client, 'changed')).toEqual([message('text!')])
    expect(events).toEqual(['http', 'mcp'])

    for (const name of ['broken', 'noText']) {
      log.error.mockClear()
      expect(await errorOf(name)).toMatchObject({ code: -32603, message: 'Internal error' })
      expect(log.error).toHaveBeenCalledTimes(1)
    }
  })

  it('tells a prompt from a tool of the same name, also of the same method', async () => {
    @Controller()
    class Both {
      @McpTool('same')
      @McpPrompt('same')
      same() {
        const { tool, prompt } = useMcpCall()
        return `tool "${tool}", prompt "${prompt}"`
      }
    }
    const { app, url } = await start(Both)
    const client = await connect(url, mode)

    const { tools } = await client.listTools()
    expect(tools).toHaveLength(1)
    expect(await listOf(client)).toEqual([{ name: 'same' }])
    const { content } = await client.callTool({ name: 'same' })
    expect(content).toEqual(text('tool "same", prompt "undefined"'))
    expect(await messagesOf(client, 'same')).toEqual([message('tool "", prompt "same"')])
    const types = app.getControllersOverview().flatMap(({ handlers }) => handlers)
    expect(types.map(({ type }) => type).filter((type) => type !== 'HTTP')).toEqual(
      expect.arrayContaining(['MCP', 'MCP_PROMPT']),
    )
  })

  it('takes prompts whose names are known only at the start of the app', async () => {
    @Controller()
    class Tools {
      @McpTool()
      ping() {}
    }
    const { mcp, url } = await start(Tools)
    const before = await connect(url, mode)
    expect(before.getServerCapabilities()).toEqual({ tools: {} })

    for (const name of ['dogs', 'cats']) {
      mcp.getMcpApp().prompt(name, { description: `About ${name}` }, () => `Tell me about ${name}.`)
    }

    const client = await connect(url, mode)
    expect(await listOf(client)).toEqual([
      { name: 'dogs', description: 'About dogs' },
      { name: 'cats', description: 'About cats' },
    ])
    expect(await messagesOf(client, 'cats')).toEqual([message('Tell me about cats.')])
  })
})

describe('the route', () => {
  @Controller()
  class Tools {
    @McpTool({ scope: 'animals:write' })
    save() {
      return 'saved'
    }

    @McpTool({ visible: () => false })
    hidden() {
      return 'hidden'
    }

    @McpTool()
    who() {
      return {}
    }
  }

  const requireScope = vi.fn((scope: string) => {
    useResponse().setHeader(
      'www-authenticate',
      `Bearer error="insufficient_scope", scope="${scope}"`,
    )
    throw new HttpError(403)
  })

  it('runs the global guards for the request, before any tool', async () => {
    const guard = defineBeforeInterceptor(() => {
      throw new HttpError(401, 'Sign in')
    }, TInterceptorPriority.GUARD)
    const { url } = await start(Tools, {
      requireScope,
      setup: (app) => app.applyGlobalInterceptors(guard),
    })
    const response = await post(url, { method: 'tools/list' })
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ message: 'Sign in' })
  })

  it('is under the global prefix, answers 405 and is no operation of the HTTP API', async () => {
    const { app, origin } = await start(Tools, { requireScope, globalPrefix: 'api' })
    const viaGet = await fetch(`${origin}/api/mcp`)
    expect(viaGet.status).toBe(405)
    expect(await statusOf(`${origin}/api/mcp`, { method: 'tools/list' })).toBe(200)
    expect(await statusOf(`${origin}/mcp`, { method: 'tools/list' })).toBe(404)

    const { mapToSwaggerSpec } = await import('@moostjs/swagger')
    expect(mapToSwaggerSpec(app.getControllersOverview()).paths).toEqual({})
    expect(getHandlerPaths(app, Tools, 'who', { type: 'MCP' })).toEqual(['who'])
    expect(getHandlerPaths(app, Tools, 'who', { type: 'HTTP' })).toEqual([])
  })

  it('asks for the scope of a tool with the answer of the request', async () => {
    const { url } = await start(Tools, { requireScope })
    const response = await post(url, callOf('save'))
    expect(response.status).toBe(403)
    expect(response.headers.get('www-authenticate')).toContain('scope="animals:write"')
    expect(requireScope).toHaveBeenCalledWith('animals:write', 'save')
    expect(await statusOf(url, callOf('who'))).toBe(200)
  })

  it('hides a tool', async () => {
    const { url } = await start(Tools, { requireScope })
    const client = await connect(url, 'legacy')
    const { tools } = await client.listTools()
    expect(tools.map(({ name }) => name)).toEqual(['save', 'who'])
  })

  describe('@Mcp()', () => {
    const guard = defineAuthGuard({ bearer: {} }, ({ bearer }) => {
      if (bearer !== 'ada') {
        throw new HttpError(403)
      }
    })
    const authorized = { authorization: 'Bearer ada' }
    const list = { method: 'tools/list' }

    it('is a route like any other: controller, path and guard', async () => {
      @Controller('assistants')
      class Entry {
        @Mcp('')
        @Authenticate(guard)
        mcp() {}
      }
      const { origin } = await start(Tools, { requireScope, entry: Entry })
      expect(await statusOf(`${origin}/mcp`, list)).toBe(404)
      expect(await statusOf(`${origin}/assistants`, list)).toBe(401)
      expect(await statusOf(`${origin}/assistants`, list, authorized)).toBe(200)
      // the guard is one of the route, not of the tools
      expect(await statusOf(`${origin}/assistants`, callOf('who'), authorized)).toBe(200)
      const viaGet = await fetch(`${origin}/assistants`, { headers: authorized })
      expect(viaGet.status).toBe(405)
    })

    it('runs the code of the method first; what it returns or throws is the answer', async () => {
      const seen = vi.fn()
      @Controller()
      class Entry {
        @Mcp()
        async mcp(@Header('x-mode') mode?: string) {
          await Promise.resolve()
          seen(mode)
          if (mode === 'closed') {
            throw new HttpError(503, 'Closed')
          }
          return mode === 'own' ? { own: true } : undefined
        }
      }
      const { url } = await start(Tools, { requireScope, entry: Entry })
      expect(await statusOf(url, list)).toBe(200)
      expect(await statusOf(url, list, { 'x-mode': 'closed' })).toBe(503)
      const own = await post(url, list, { 'x-mode': 'own' })
      expect(await own.json()).toEqual({ own: true })
      expect(seen).toHaveBeenCalledTimes(3)
    })

    it('calls the method for each request, with resolvers: the message, headers, a service', async () => {
      const seen = vi.fn()
      @Injectable()
      class Audit {
        write = seen
      }
      @Controller()
      class Entry {
        constructor(private audit: Audit) {}

        @Mcp()
        mcp(@Body() message: any, @Header('user-agent') agent: string) {
          this.audit.write(agent, message.method, message.params?.name)
        }
      }
      const { url } = await start(Tools, { requireScope, entry: Entry })
      const agent = { 'user-agent': 'test' }
      expect(await statusOf(url, list, agent)).toBe(200)
      const called = await post(url, callOf('who'), agent)
      expect(called.status).toBe(200)
      expect(await called.text()).toContain('"result"')
      expect(await statusOf(url, callOf('save'), agent)).toBe(403)
      expect(seen.mock.calls).toEqual([
        ['test', 'tools/list', undefined],
        ['test', 'tools/call', 'who'],
        ['test', 'tools/call', 'save'],
      ])
    })

    it('answers before the other interceptors look at the answer or an error', async () => {
      const responses: unknown[] = []
      const errors: unknown[] = []
      @Controller()
      class Entry {
        @Intercept(
          defineInterceptor(
            {
              after: (response) => {
                responses.push(response)
              },
              error: (error) => {
                errors.push(error)
              },
            },
            TInterceptorPriority.AFTER_ALL,
          ),
        )
        @Mcp()
        mcp() {}
      }
      const { url } = await start(Tools, { requireScope, entry: Entry })
      expect(await statusOf(url, list)).toBe(200)
      expect(responses).toEqual([expect.any(Response)])
      expect(await statusOf(url, callOf('save'))).toBe(403)
      expect(errors).toEqual([expect.any(HttpError)])
    })

    it('is inherited, and the method of the subclass runs once', async () => {
      const seen = vi.fn()
      @Controller()
      class Base {
        @Mcp()
        mcp() {}
      }
      @Inherit()
      @Controller('v2')
      class Entry extends Base {
        mcp() {
          seen()
        }
      }
      const { origin } = await start(Tools, { requireScope, entry: Entry })
      expect(await statusOf(`${origin}/v2/mcp`, list)).toBe(200)
      expect(seen).toHaveBeenCalledTimes(1)
    })
  })

  it('answers with handle() in a route of your own', async () => {
    @Controller('assistants')
    class Route {
      constructor(private mcp: MoostMcp) {}

      @All('')
      handle() {
        return this.mcp.handle()
      }
    }
    const { origin } = await start([Tools, Route], { requireScope })
    expect(await statusOf(`${origin}/assistants`, { method: 'tools/list' })).toBe(200)
  })
})

describe('the start of the app', () => {
  const refuses = (controller: Function | Function[], message: RegExp, opts = {}) =>
    expect(boot(controller, opts)).rejects.toThrow(message)

  const toolWith = (type: unknown, options: object = {}) => {
    @Controller()
    class Tools {
      @McpTool(options)
      find(@McpInput() _input: any) {}
    }
    return withInput(Tools, ['find'], type)
  }

  it('fails without the HTTP adapter', () =>
    refuses(toolWith(FindAnimals), /attach MoostHttp/, { noHttp: true }))

  it('fails for an input that is no model, or no object', async () => {
    await refuses(toolWith(Object), /Tools\.find\(\): the type of @McpInput\(\).*"import type"/)
    await refuses(toolWith(undefined), /Tools\.find\(\).*model/)
    await refuses(toolWith(model({}, {}, '')), /Tools\.find\(\).*must be an object/)
  })

  it('fails for models without jsonSchema', async () => {
    await refuses(toolWith(FindAnimals), /buildJsonSchema/, { jsonSchema: undefined })
    @Controller()
    class NoModels {
      @McpTool()
      ping() {}
    }
    await expect(boot(NoModels, { jsonSchema: undefined })).resolves.toBeDefined()
  })

  it('fails for an output, a scope or a visible that would not be checked', async () => {
    await refuses(toolWith(FindAnimals, { visible: undefined }), /Tools\.find\(\): visible/)
    await refuses(toolWith(FindAnimals, { output: undefined }), /Tools\.find\(\): output/)
    await refuses(toolWith(FindAnimals, { scope: 'x' }), /Tools\.find\(\).*requireScope/)
    await refuses(toolWith(FindAnimals, { scope: undefined }), /scope.*text/, {
      requireScope: () => {},
    })
  })

  it('fails for two tools of one name', async () => {
    @Controller()
    class Other {
      @McpTool('find')
      search() {}
    }
    await refuses([toolWith(FindAnimals), Other], /"find": Tools\.find\(\) and Other\.search\(\)/)
  })

  it('fails for two prompts of one name, or a visible that would not be checked', async () => {
    @Controller()
    class Prompts {
      @McpPrompt('plan')
      first() {}

      @McpPrompt('plan')
      second() {}
    }
    await refuses(Prompts, /Two prompts .*"plan": Prompts\.first\(\) and Prompts\.second\(\)/)
    @Controller()
    class Unchecked {
      @McpPrompt({ visible: undefined })
      plan() {}
    }
    await refuses(Unchecked, /Unchecked\.plan\(\): visible/)
  })

  it('builds each schema once', async () => {
    const jsonSchema = vi.fn(buildJsonSchema)
    const { url } = await start(toolWith(FindAnimals), { jsonSchema: jsonSchema as never })
    expect(jsonSchema).toHaveBeenCalledTimes(1)
    expect(jsonSchema).toHaveBeenCalledWith(FindAnimals, { closed: true, optionalNull: false })
    await statusOf(url, { method: 'tools/list' })
    expect(jsonSchema).toHaveBeenCalledTimes(1)
  })
})

describe('a limit for the size of a call', () => {
  @Controller()
  class Route {
    @Mcp()
    @BodySizeLimit(100_000)
    mcp() {}
  }
  @Controller()
  class Tools {
    @McpTool()
    find() {
      return 'found'
    }
  }

  it('is that of the route: a larger one is refused before it is read', async () => {
    const { url } = await start(Tools, { entry: Route })
    expect(await statusOf(url, callOf('find'))).toBe(200)
    const many = Object.fromEntries(Array.from({ length: 20_000 }, (_, i) => [`k${i}`, 1]))
    expect(await statusOf(url, callOf('find', many))).toBe(413)
  })
})

describe('interceptor that turns validation errors into HTTP', () => {
  it('keeps the lines for the assistant', async () => {
    @Controller()
    class Tools {
      @McpTool()
      find(@McpInput() _input: any) {}
    }
    const toHttp = defineInterceptor(
      {
        error: (error: any, reply) => {
          if (error.errors) {
            reply(new HttpError(400, { message: error.message, errors: error.errors } as never))
          }
        },
      },
      TInterceptorPriority.CATCH_ERROR,
    )
    const { url } = await start(withInput(Tools, ['find'], FindAnimals), {
      setup: (app) => app.applyGlobalInterceptors(toHttp),
    })
    const client = await connect(url, 'legacy')
    const { content } = await client.callTool({ name: 'find' })
    expect(content).toEqual(text('name: Expected string, got undefined'))
  })
})
