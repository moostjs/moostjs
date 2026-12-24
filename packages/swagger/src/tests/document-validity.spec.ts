// oxlint-disable max-classes-per-file -- the DTOs and controllers of each scenario
import {
  All,
  Authenticate,
  BodyStream,
  defineAuthGuard,
  FormParts,
  Get,
  MoostHttp,
  Post,
  Query,
  Upgrade,
  UploadedFile,
} from '@moostjs/event-http'
import { clearGlobalWooks, Controller, Id, Moost, Optional, Param } from 'moost'
import { describe, expect, it } from 'vitest'

import {
  SwaggerDescription,
  SwaggerExclude,
  SwaggerLink,
  SwaggerOperationId,
  SwaggerParam,
  SwaggerPublic,
  SwaggerRequestBody,
  SwaggerResponse,
  SwaggerSecurity,
  SwaggerTag,
} from '../decorators'
import { mapToSwaggerSpec } from '../mapping'
import type { TSwaggerOptions, TSwaggerSchema } from '../mapping'

/** The generated document as a client reads it. */
async function specOf(controllers: (Function | [string, Function])[], options?: TSwaggerOptions) {
  clearGlobalWooks()
  const app = new Moost()
  app.adapter(new MoostHttp())
  app.registerControllers(...(controllers as Function[]))
  await app.init()
  const spec = mapToSwaggerSpec(app.getControllersOverview(), options)
  return JSON.parse(JSON.stringify(spec)) as typeof spec
}

/** A class with this name and JSON schema (`$defs` included). */
function dto(name: string, schema: TSwaggerSchema): Function {
  const type = class {
    static toJsonSchema() {
      return schema
    }
  }
  Object.defineProperty(type, 'name', { value: name })
  return type
}

const obj = (properties: Record<string, TSwaggerSchema>): TSwaggerSchema => ({
  type: 'object',
  properties,
})
const STRING: TSwaggerSchema = { type: 'string' }

/** Every `$ref` below `node`. */
function refsOf(node: unknown): string[] {
  if (!node || typeof node !== 'object') {
    return []
  }
  return Object.entries(node).flatMap(([key, value]) =>
    key === '$ref' ? [value as string] : refsOf(value),
  )
}

describe('operations', () => {
  @Controller('ops')
  class OpsController {
    @All('all')
    @Id('anyMethod')
    all() {}

    @Upgrade('ws')
    ws() {}

    @Get('nothing')
    nothing() {}

    @Post('later')
    async later() {
      return {}
    }

    @Get('one/:id')
    one(@Optional() @Param('id') _id: string) {}
  }

  it('documents @All() under real methods, and no WebSocket upgrade', async () => {
    const { paths } = await specOf([OpsController])
    expect(Object.keys(paths['/ops/all'])).toEqual(['get', 'post', 'put', 'patch', 'delete'])
    expect(paths['/ops/ws']).toBeUndefined()
  })

  it('gives every operation a response', async () => {
    const { paths } = await specOf([OpsController])
    expect(paths['/ops/nothing'].get.responses).toEqual({ 200: { description: 'OK', content: {} } })
    expect(paths['/ops/later'].post.responses).toEqual({
      201: { description: 'Created', content: {} },
    })
  })

  it('marks path parameters as required, optional or not', async () => {
    const { paths } = await specOf([OpsController])
    expect(paths['/ops/one/{id}'].get.parameters).toEqual([
      { name: 'id', in: 'path', required: true, schema: STRING },
    ])
  })

  it('keeps operation ids unique: repeated ones become the generated id', async () => {
    @Controller()
    class MountedTwice {
      @Get('item')
      @SwaggerOperationId('getItem')
      item() {}
    }
    const { paths } = await specOf([['a', MountedTwice], ['b', MountedTwice], OpsController])
    expect(paths['/a/item'].get.operationId).toBe('getItem')
    expect(paths['/b/item'].get.operationId).toBe('GET__b_item')
    const ids = Object.values(paths).flatMap((ops) => Object.values(ops).map((o) => o.operationId))
    expect(ids).toContain('anyMethod')
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('bodies and examples', () => {
  const User = dto('User', obj({ name: STRING }))

  @Controller('users')
  class UsersController {
    @Post('wrapped')
    @SwaggerRequestBody({ response: User })
    wrapped() {}

    @Post('direct')
    @SwaggerRequestBody(User)
    direct() {}

    @Get('example')
    @SwaggerResponse(200, User, { name: 'Alice' })
    example() {}
  }

  it('takes the type of @SwaggerRequestBody({ response }) without a contentType', async () => {
    const { paths } = await specOf([UsersController])
    for (const path of ['/users/wrapped', '/users/direct']) {
      expect(paths[path].post.requestBody?.content).toEqual({
        'application/json': { schema: { $ref: '#/components/schemas/User' } },
      })
    }
  })

  it('puts the example of a response beside its schema, where a $ref does not hide it', async () => {
    const { paths } = await specOf([UsersController])
    expect(paths['/users/example'].get.responses?.[200].content['*/*']).toEqual({
      schema: { $ref: '#/components/schemas/User' },
      example: { name: 'Alice' },
    })
  })
})

describe('uploads', () => {
  const FILE = { type: 'string', format: 'binary' }

  @Controller('uploads')
  class UploadsController {
    @Post('one')
    one(@UploadedFile() _file: unknown) {}

    @Post('named')
    named(@UploadedFile({ field: 'document' }) _file: unknown) {}

    @Post('parts')
    parts(@FormParts() _parts: unknown) {}

    @Post('stream')
    stream(@BodyStream() _body: unknown) {}

    @Post('described')
    @SwaggerRequestBody({ contentType: 'multipart/form-data', response: obj({ title: STRING }) })
    described(@FormParts() _parts: unknown) {}
  }

  it('documents the body of @UploadedFile, @FormParts and @BodyStream', async () => {
    const { paths } = await specOf([UploadsController])
    const body = (path: string) => paths[`/uploads/${path}`].post.requestBody
    const fileOf = (field: string) => ({
      'multipart/form-data': {
        schema: { type: 'object', properties: { [field]: FILE }, required: [field] },
      },
      'application/octet-stream': { schema: FILE },
    })
    expect(body('one')).toEqual({ required: true, content: fileOf('file') })
    expect(body('named')).toEqual({ required: true, content: fileOf('document') })
    expect(body('parts')?.content).toEqual({
      'multipart/form-data': { schema: { type: 'object' } },
    })
    expect(body('stream')?.content).toEqual({ 'application/octet-stream': { schema: FILE } })
  })

  it('keeps the schema of @SwaggerRequestBody', async () => {
    const { paths } = await specOf([UploadsController])
    expect(paths['/uploads/described'].post.requestBody?.content).toEqual({
      'multipart/form-data': { schema: { type: 'object', properties: { title: STRING } } },
    })
  })
})

describe('$defs of different types with one name', () => {
  const postal = obj({ street: STRING, country: { $ref: '#/$defs/Country' } })
  const socket = obj({ ip: STRING, peer: { $ref: '#/$defs/Address' } })
  const Order = dto('Order', {
    ...obj({ ship: { $ref: '#/$defs/Address' } }),
    $defs: { Address: postal, Country: obj({ iso: STRING }) },
  })
  const Host = dto('Host', {
    ...obj({
      bind: { $ref: '#/$defs/Address' },
      all: { type: 'array', items: { $ref: '#/$defs/Address' } },
    }),
    discriminator: { propertyName: 'kind', mapping: { tcp: '#/$defs/Address' } },
    $defs: { Address: socket },
  })
  // same Address text as Order's, another Country behind it
  const Invoice = dto('Invoice', {
    ...obj({ bill: { $ref: '#/$defs/Address' } }),
    $defs: { Address: postal, Country: obj({ name: STRING }) },
  })
  const Address = dto('Address', obj({ line: STRING }))

  /** One handler per type, in this order. */
  async function schemasOf(...types: Function[]) {
    @Controller('defs')
    class DefsController {
      @Get('all')
      all() {}
    }
    for (const [i, type] of types.entries()) {
      SwaggerResponse(200 + i, type)(DefsController.prototype, 'all', {} as never)
    }
    const { components } = await specOf([DefsController])
    return components.schemas
  }

  it('gives each its own component and points every ref at the right one', async () => {
    const schemas = await schemasOf(Order, Host, Invoice, Address)
    const at = (ref?: string) => schemas[ref!.replace('#/components/schemas/', '')]
    const refOf = (schema: TSwaggerSchema, prop: string) => schema.properties![prop].$ref

    const orderAddress = at(refOf(schemas.Order, 'ship'))
    expect(Object.keys(orderAddress.properties!)).toEqual(['street', 'country'])
    expect(Object.keys(at(refOf(orderAddress, 'country')).properties!)).toEqual(['iso'])

    const invoiceAddress = at(refOf(schemas.Invoice, 'bill'))
    expect(Object.keys(at(refOf(invoiceAddress, 'country')).properties!)).toEqual(['name'])

    const hostRef = refOf(schemas.Host, 'bind')
    expect(Object.keys(at(hostRef).properties!)).toEqual(['ip', 'peer'])
    // consistently: the recursion, array items and the discriminator name the same component
    expect(refOf(at(hostRef), 'peer')).toBe(hostRef)
    expect((schemas.Host.properties!.all.items as TSwaggerSchema).$ref).toBe(hostRef)
    expect(schemas.Host.discriminator!.mapping).toEqual({ tcp: hostRef })

    // a class of that name does not replace a hoisted definition either
    expect(Object.values(schemas)).toContainEqual(obj({ line: STRING }))
    for (const ref of refsOf(schemas)) {
      expect(at(ref)).toBeDefined()
    }
  })

  it('shares one component between equal definitions, and with the class they come from', async () => {
    const tree: TSwaggerSchema = obj({ parent: { $ref: '#/$defs/Tree' } })
    const Tree = dto('Tree', { ...tree, $defs: { Tree: tree } })
    const Forest = dto('Forest', {
      ...obj({ tree: { $ref: '#/$defs/Tree' }, address: { $ref: '#/$defs/Address' } }),
      $defs: { Tree: tree, Address: obj({ line: STRING }) },
    })
    for (const types of [
      [Tree, Forest, Address],
      [Address, Forest, Tree],
    ]) {
      expect(Object.keys(await schemasOf(...types)).toSorted()).toEqual([
        'Address',
        'Forest',
        'Tree',
      ])
    }
  })
})

describe('security schemes of guards with different credentials', () => {
  const key = (name: string, description?: string) =>
    defineAuthGuard({ apiKey: { name, in: 'header', description } }, () => undefined)
  const cookie = (name: string) => defineAuthGuard({ cookie: { name } }, () => undefined)

  @Controller('keys')
  class KeysController {
    @Authenticate(key('X-API-Key'))
    @Get('user')
    user() {}

    @Authenticate(key('X-Admin-Key'))
    @Get('admin')
    admin() {}

    @Authenticate(key('x-api-key'))
    @Get('again')
    again() {}

    @Authenticate(cookie('sid'))
    @Get('sid')
    sid() {}

    @Authenticate(cookie('admin_sid'))
    @Get('admin-sid')
    adminSid() {}
  }

  it('names one scheme per credential', async () => {
    const { paths, components } = await specOf([KeysController], {
      securitySchemes: {
        apiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'Ask support' },
      },
    })
    expect(components.securitySchemes).toEqual({
      apiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'Ask support' },
      apiKeyAuth_1: { type: 'apiKey', in: 'header', name: 'X-Admin-Key' },
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'sid' },
      cookieAuth_1: { type: 'apiKey', in: 'cookie', name: 'admin_sid' },
    })
    const security = (name: string) => paths[`/keys/${name}`].get.security
    expect(security('user')).toEqual([{ apiKeyAuth: [] }])
    expect(security('admin')).toEqual([{ apiKeyAuth_1: [] }])
    expect(security('again')).toEqual([{ apiKeyAuth: [] }])
    expect(security('sid')).toEqual([{ cookieAuth: [] }])
    expect(security('admin-sid')).toEqual([{ cookieAuth_1: [] }])
  })
})

describe('OpenAPI 3.1 nullable', () => {
  it('allows null next to a $ref or a union instead of narrowing them to it', async () => {
    const Leaf = obj({ a: STRING })
    @SwaggerDescription('Holder')
    class Holder {
      static toJsonSchema() {
        return {
          ...obj({
            ref: { $ref: '#/$defs/Leaf', nullable: true },
            union: { anyOf: [STRING, { type: 'string', nullable: true }], nullable: true },
            any: { nullable: true },
          }),
          $defs: { Leaf },
        }
      }
    }
    @Controller('nullable')
    class NullableController {
      @Get('it')
      @SwaggerResponse(Holder)
      it() {}
    }
    const { components } = await specOf([NullableController], { openapiVersion: '3.1' })
    expect(components.schemas.Holder.properties).toEqual({
      ref: { anyOf: [{ $ref: '#/components/schemas/Leaf' }, { type: 'null' }] },
      union: {
        anyOf: [{ anyOf: [STRING, { type: ['string', 'null'] }] }, { type: 'null' }],
      },
      any: {},
    })
  })
})

describe('@All() next to a route for one method', () => {
  @Controller('mixed')
  class MixedController {
    @Get('after')
    @Id('typedAfter')
    getFirst() {}

    @All('after')
    @SwaggerTag('any')
    @Id('anyAfter')
    anyLast() {}

    @All('before')
    @Id('anyBefore')
    anyFirst() {}

    @Get('before')
    @Id('typedBefore')
    getLast() {}

    @All('hidden')
    @Id('anyHidden')
    anyHidden() {}

    @SwaggerExclude()
    @Get('hidden')
    getHidden() {}

    @Post('linked')
    @SwaggerLink('any', { handler: [MixedController, 'anyLast'] })
    linked() {}
  }

  it('fills only the methods without a route of their own, in any order', async () => {
    const { paths } = await specOf([MixedController])
    const ids = (path: string) =>
      Object.fromEntries(Object.entries(paths[path]).map(([m, op]) => [m, op.operationId]))
    for (const [path, name] of [
      ['/mixed/after', 'After'],
      ['/mixed/before', 'Before'],
    ]) {
      expect(Object.keys(paths[path]).toSorted()).toEqual(['delete', 'get', 'patch', 'post', 'put'])
      expect(ids(path)).toMatchObject({ get: `typed${name}`, post: `any${name}` })
    }
    expect(paths['/mixed/after'].get.tags).toEqual([])
    // a route kept out of the document is not documented as the @All() one
    expect(Object.keys(paths['/mixed/hidden'])).not.toContain('get')
    const operationIds = Object.values(paths).flatMap((ops) =>
      Object.values(ops).map((op) => op.operationId),
    )
    expect(operationIds).toContain(
      paths['/mixed/linked'].post.responses?.['201']?.links?.any.operationId,
    )
  })
})

describe('null and unknown array items per OpenAPI version', () => {
  // the shapes Atscript emits for optional and nullable fields
  const NULL: TSwaggerSchema = { type: 'null' }
  const Leaf = obj({ a: STRING })
  const Dto = dto('Dto', {
    ...obj({
      text: { type: ['string', 'null'], minLength: 2 },
      choice: { type: ['string', 'null'], enum: ['a', null] },
      ref: { anyOf: [{ $ref: '#/$defs/Leaf' }, NULL], description: 'a leaf' },
      union: { anyOf: [STRING, { type: 'number' }, NULL] },
      single: { anyOf: [{ type: 'object', properties: {} }, NULL] },
      mixed: { type: ['string', 'number'] },
      nothing: NULL,
      list: { type: 'array' },
      nested: { type: 'array', items: { type: ['number', 'null'] } },
    }),
    $defs: { Leaf },
  })

  @Controller('nulls')
  class NullsController {
    @Get('it')
    @SwaggerResponse(Dto as never)
    it(@Query('ids') _ids: string[]) {}

    @Post('inline')
    @SwaggerResponse({ type: ['string', 'null'] } as never)
    @SwaggerRequestBody({ type: 'array' })
    inline() {}
  }

  it('3.0 (default): nullable instead of a null type, and items on every array', async () => {
    const { components, paths } = await specOf([NullsController])
    const leaf = { $ref: '#/components/schemas/Leaf' }
    expect(components.schemas.Dto.properties).toEqual({
      text: { type: 'string', nullable: true, minLength: 2 },
      choice: { type: 'string', nullable: true, enum: ['a', null] },
      ref: { allOf: [leaf], nullable: true, description: 'a leaf' },
      union: { anyOf: [STRING, { type: 'number' }], nullable: true },
      single: { type: 'object', properties: {}, nullable: true },
      mixed: { anyOf: [STRING, { type: 'number' }] },
      nothing: { enum: [null], nullable: true },
      list: { type: 'array', items: {} },
      nested: { type: 'array', items: { type: 'number', nullable: true } },
    })
    const inline = paths['/nulls/inline'].post
    expect(Object.values(inline.responses!['201'].content)[0].schema).toEqual({
      type: 'string',
      nullable: true,
    })
    expect(inline.requestBody!.content['application/json'].schema).toEqual({
      type: 'array',
      items: {},
    })
  })

  it('3.1: keeps the null types as they are', async () => {
    const { components } = await specOf([NullsController], { openapiVersion: '3.1' })
    expect(components.schemas.Dto.properties).toMatchObject({
      text: { type: ['string', 'null'], minLength: 2 },
      ref: { anyOf: [{ $ref: '#/components/schemas/Leaf' }, NULL] },
      nothing: NULL,
    })
  })
})

describe('responses without a schema', () => {
  const User = dto('User', obj({ name: STRING }))
  /** An Atscript type of a project that emits no schemas. */
  const NoSchema = Object.assign(class {}, {
    __is_atscript_annotated_type: true,
    toJsonSchema() {
      throw new Error('off')
    },
  })

  @Controller('bare')
  class BareController {
    @Get('taken')
    @SwaggerResponse(User)
    @SwaggerResponse(409, { description: 'Name is taken' })
    taken() {}

    @Get('done')
    @SwaggerResponse({ description: 'Done' })
    done() {}

    @Get('typed')
    @SwaggerResponse(200, { description: 'The names' })
    typed(): string {
      return ''
    }

    @Get('typed-default')
    @SwaggerResponse({ description: 'The names' })
    typedDefault(): string {
      return ''
    }

    @Get('later')
    @SwaggerResponse({ description: 'The user' })
    async later() {}

    @Get('unknown')
    @SwaggerResponse({ description: 'The user', response: NoSchema })
    unknown() {}
  }

  it('documents a response that has only a description', async () => {
    const { paths } = await specOf([BareController])
    expect(paths['/bare/taken'].get.responses).toEqual({
      200: { description: 'OK', content: { '*/*': { schema: expect.anything() } } },
      409: { description: 'Name is taken', content: {} },
    })
    expect(paths['/bare/done'].get.responses).toEqual({
      204: { description: 'Done', content: {} },
    })
  })

  it('keeps the body and status that the handler or the response type tell', async () => {
    const { paths } = await specOf([BareController])
    const names = { description: 'The names', content: { '*/*': { schema: STRING } } }
    expect(paths['/bare/typed'].get.responses).toEqual({ 200: names })
    expect(paths['/bare/typed-default'].get.responses).toEqual({ 200: names })
    for (const path of ['/bare/later', '/bare/unknown']) {
      expect(paths[path].get.responses).toEqual({ 200: { description: 'The user', content: {} } })
    }
  })
})

describe('falsy examples', () => {
  @Controller('falsy')
  class FalsyController {
    @Get('zero')
    @SwaggerResponse(200, Number, 0)
    zero() {}

    @Get('no')
    @SwaggerResponse(Boolean, false)
    no() {}

    @Get('empty')
    @SwaggerResponse(200, { response: String, example: '' })
    empty() {}

    @Get('none')
    @SwaggerResponse(200, String)
    none() {}
  }

  it('keeps 0, false and an empty string', async () => {
    const { paths } = await specOf([FalsyController])
    const media = (path: string) => paths[`/falsy/${path}`].get.responses![200].content['*/*']
    expect(media('zero').example).toBe(0)
    expect(media('no').example).toBe(false)
    expect(media('empty').example).toBe('')
    expect(media('none')).not.toHaveProperty('example')
  })
})

describe('@SwaggerParam for a parameter the handler takes', () => {
  const TAGS: TSwaggerSchema = { type: 'array', items: STRING }

  @Controller('described')
  class DescribedController {
    @Get('query')
    @SwaggerParam({ name: 'tag', in: 'query', type: TAGS, description: 'Tags', required: false })
    query(@Query('tag') _tags: string[], @Query('q') _q: string) {}

    @Get('partly')
    @SwaggerParam({ name: 'page', in: 'query', description: 'Page number' })
    partly(@Query('page') _page: number) {}

    @Get('path/:id')
    @SwaggerParam({ name: 'id', in: 'path', type: { type: 'integer' }, description: 'User id' })
    path(@Param('id') _id: string) {}
  }

  it('is one parameter, described by @SwaggerParam', async () => {
    const { paths } = await specOf([DescribedController])
    expect(paths['/described/query'].get.parameters).toEqual([
      { name: 'tag', in: 'query', description: 'Tags', required: false, schema: TAGS },
      { name: 'q', in: 'query', required: true, schema: STRING },
    ])
    expect(paths['/described/path/{id}'].get.parameters).toEqual([
      {
        name: 'id',
        in: 'path',
        description: 'User id',
        required: true,
        schema: { type: 'integer' },
      },
    ])
  })

  it('takes from the handler what @SwaggerParam leaves out', async () => {
    const { paths } = await specOf([DescribedController])
    expect(paths['/described/partly'].get.parameters).toEqual([
      {
        name: 'page',
        in: 'query',
        description: 'Page number',
        required: true,
        schema: { type: 'number' },
      },
    ])
  })
})

describe('const per OpenAPI version', () => {
  const Cat = dto('Cat', obj({ petType: { type: 'string', const: 'cat' }, none: { const: null } }))

  @Controller('pets')
  class PetsController {
    @Get('it')
    @SwaggerResponse(Cat)
    it() {}
  }

  it('3.0 (default): an enum of one value; 3.1: const', async () => {
    const v30 = await specOf([PetsController])
    expect(v30.components.schemas.Cat.properties).toEqual({
      petType: { type: 'string', enum: ['cat'] },
      none: { enum: [null], nullable: true },
    })
    const v31 = await specOf([PetsController], { openapiVersion: '3.1' })
    expect(v31.components.schemas.Cat.properties).toEqual({
      petType: { type: 'string', const: 'cat' },
      none: { const: null },
    })
  })
})

describe('optional fields of a whole-query object', () => {
  class OrdersQuery {
    static toJsonSchema(): TSwaggerSchema {
      return {
        type: 'object',
        properties: {
          q: { type: 'string' },
          page: { type: ['number', 'null'], minimum: 1 },
          status: {
            anyOf: [{ type: 'string', enum: ['open', 'paid'] }, { type: 'null' }],
            description: 'Order status',
          },
          sort: { type: ['string', 'null'], enum: ['asc', 'desc', null] },
          kind: { anyOf: [{ $ref: '#/$defs/Kind' }, { type: 'null' }] },
          tags: { type: ['array', 'null'], items: STRING },
          flag: { type: 'boolean', nullable: true },
          nested: { anyOf: [obj({ a: STRING }), { type: 'null' }] },
        },
        required: ['q'],
        $defs: { Kind: { type: 'string', enum: ['a', 'b'] } },
      }
    }
  }

  @Controller('orders')
  class OrdersController {
    @Get('list')
    list(@Query() _q: OrdersQuery) {}
  }

  it.each(['3.0', '3.1'] as const)('%s: not required, without null', async (openapiVersion) => {
    const { paths } = await specOf([OrdersController], { openapiVersion })
    const optional = (name: string, schema: TSwaggerSchema) => ({
      name,
      in: 'query',
      required: false,
      schema,
    })
    expect(paths['/orders/list'].get.parameters).toEqual([
      { name: 'q', in: 'query', required: true, schema: STRING },
      optional('page', { type: 'number', minimum: 1 }),
      {
        ...optional('status', {
          type: 'string',
          enum: ['open', 'paid'],
          description: 'Order status',
        }),
        description: 'Order status',
      },
      optional('sort', { type: 'string', enum: ['asc', 'desc'] }),
      optional('kind', { type: 'string', enum: ['a', 'b'] }),
      optional('tags', { type: 'array', items: STRING }),
      optional('flag', { type: 'boolean' }),
    ])
  })
})

describe('guards on the controller and on the method', () => {
  const bearer = defineAuthGuard({ bearer: {} }, () => undefined)
  const apiKey = defineAuthGuard({ apiKey: { name: 'x-key', in: 'header' } }, () => undefined)
  const basicOrCookie = defineAuthGuard({ basic: {}, cookie: { name: 'sid' } }, () => undefined)

  @Authenticate(bearer)
  @Controller('both')
  class BothController {
    @Get('one')
    @Authenticate(apiKey)
    one() {}

    @Get('either')
    @Authenticate(basicOrCookie)
    either() {}

    @Get('inherited')
    inherited() {}

    @Get('public')
    @SwaggerPublic()
    @Authenticate(apiKey)
    public() {}

    @Get('stated')
    @SwaggerSecurity('custom')
    @Authenticate(apiKey)
    stated() {}
  }

  @Authenticate(bearer)
  @SwaggerPublic()
  @Controller('open')
  class OpenController {
    @Get('one')
    @Authenticate(apiKey)
    one() {}
  }

  @Authenticate(bearer)
  @SwaggerSecurity('custom')
  @Controller('stated')
  class StatedController {
    @Get('one')
    @Authenticate(apiKey)
    one() {}
  }

  it('are needed together', async () => {
    const { paths, components } = await specOf([BothController])
    const security = (name: string) => paths[`/both/${name}`].get.security
    expect(security('one')).toEqual([{ bearerAuth: [], apiKeyAuth: [] }])
    expect(security('either')).toEqual([
      { bearerAuth: [], basicAuth: [] },
      { bearerAuth: [], cookieAuth: [] },
    ])
    expect(security('inherited')).toEqual([{ bearerAuth: [] }])
    expect(Object.keys(components.securitySchemes!)).toEqual(
      expect.arrayContaining(['bearerAuth', 'apiKeyAuth', 'basicAuth', 'cookieAuth']),
    )
  })

  it('give way to @SwaggerPublic and @SwaggerSecurity of their own level', async () => {
    const { paths } = await specOf([BothController, OpenController, StatedController])
    expect(paths['/both/public'].get.security).toEqual([])
    expect(paths['/both/stated'].get.security).toEqual([{ custom: [] }])
    expect(paths['/open/one'].get.security).toEqual([{ apiKeyAuth: [] }])
    expect(paths['/stated/one'].get.security).toEqual([{ apiKeyAuth: [] }])
  })
})
