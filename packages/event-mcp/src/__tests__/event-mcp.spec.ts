import { readFile } from 'fs/promises'
import { inspect } from 'util'

import { All, Authenticate, defineAuthGuard, HttpError } from '@moostjs/event-http'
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
  Injectable,
  Intercept,
  Label,
  TInterceptorPriority,
  useLogger,
} from 'moost'
import { describe, expect, it, vi } from 'vitest'

import { McpInput, McpTool, McpToolError, mcpResult, MoostMcp, useMcpCall } from '..'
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

  it('can be a method of a controller of the app, with its own guard', async () => {
    const guard = defineAuthGuard({ bearer: {} }, ({ bearer }) => {
      if (bearer !== 'ada') {
        throw new HttpError(403)
      }
    })
    @Controller('assistants')
    class Route {
      constructor(private mcp: MoostMcp) {}

      @All('')
      @Authenticate(guard)
      handle() {
        return this.mcp.handle()
      }
    }
    const { origin } = await start([Tools, Route], { requireScope, path: undefined })
    const list = { method: 'tools/list' }
    expect(await statusOf(`${origin}/mcp`, list)).toBe(404)
    expect(await statusOf(`${origin}/assistants`, list)).toBe(401)
    const authorized = { authorization: 'Bearer ada' }
    expect(await statusOf(`${origin}/assistants`, list, authorized)).toBe(200)
    // the guard is one of the route, not of the tools
    expect(await statusOf(`${origin}/assistants`, callOf('who'), authorized)).toBe(200)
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

  it('builds each schema once', async () => {
    const jsonSchema = vi.fn(buildJsonSchema)
    const { url } = await start(toolWith(FindAnimals), { jsonSchema: jsonSchema as never })
    expect(jsonSchema).toHaveBeenCalledTimes(1)
    expect(jsonSchema).toHaveBeenCalledWith(FindAnimals, { closed: true })
    await statusOf(url, { method: 'tools/list' })
    expect(jsonSchema).toHaveBeenCalledTimes(1)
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
