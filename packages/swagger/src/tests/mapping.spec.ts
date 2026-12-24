import { MoostHttp } from '@moostjs/event-http'
import type { TControllerOverview } from 'moost'
import { clearGlobalWooks, Moost } from 'moost'

import { mapToSwaggerSpec } from '../mapping'
import {
  AllPublicController,
  ArrayController,
  CallbackBasicController,
  CallbackCustomController,
  CallbackMultiController,
  CollisionController,
  ControllerSecurityController,
  DeprecatedController,
  DescribedSchemaController,
  DiscriminatorController,
  LinkByHandlerRefController,
  LinkByOperationIdController,
  LinkStatusCodeController,
  MultiLinkController,
  OperationIdController,
  ResponseHeadersController,
  ExampleDataController,
  ExampleDataOverrideController,
  ExcludedController,
  ExternalDocsController,
  MultiAuthController,
  MultiContentTypeController,
  PartialDeprecatedController,
  PartialExcludeController,
  PrimitiveController,
  RequiredBodyController,
  SecuredController,
  StackedAuthController,
  StatusCodeController,
  SwaggerControllerTest,
  TaggedController,
} from './mapping.artifacts'
import { describe, it, expect, beforeAll } from 'vitest'

/**
 * A `MoostHttp` on a fresh global router, so every app in this file gets its own. The apps are
 * created while the file is collected, before any hook runs: a `beforeEach()` would be too late.
 */
function freshMoostHttp() {
  clearGlobalWooks()
  return new MoostHttp()
}

const app = new Moost()
app.adapter(freshMoostHttp())
app.registerControllers(SwaggerControllerTest)
let metadata: TControllerOverview[]
let spec: ReturnType<typeof mapToSwaggerSpec>
describe('mapping', () => {
  beforeAll(async () => {
    await app.init()
    metadata = app.getControllersOverview()
    spec = mapToSwaggerSpec(metadata)
  })
  it('must map controllersOverview to OpenAPI spec', () => {
    const spec = mapToSwaggerSpec(metadata)
    expect(spec.info).toEqual({
      title: 'API Documentation',
      version: '1.0.0',
    })
    expect(spec.openapi).toBe('3.0.0')
    expect(spec.paths).toBeDefined()
    expect(spec.paths['/prefix/test-query']).toBeDefined()
    expect(spec.paths['/prefix/test-query-single']).toBeDefined()
    expect(spec.paths['/prefix/test-response/{name}']).toBeDefined()
    expect(spec.paths['/prefix/test-query'].get).toBeDefined()
    expect(spec.paths['/prefix/test-query-single'].get).toBeDefined()
    expect(spec.paths['/prefix/test-response/{name}'].get).toBeDefined()
    expect(spec.paths['/prefix/postBody'].post).toBeDefined()
    expect(spec.paths['/prefix/postBodyExplicit'].post).toBeDefined()
  })

  it('must parse complex query type', () => {
    const toTest = spec.paths['/prefix/test-query'].get
    expect(toTest.operationId).toEqual('GET__prefix_test_query')
    expect(toTest.parameters).toHaveLength(3)
    expect(toTest.parameters[0]).toEqual({
      description: undefined,
      in: 'query',
      name: 'name',
      required: true,
      schema: {
        maxLength: 20,
        minLength: 10,
        pattern: 'test',
        type: 'string',
      },
    })
    expect(toTest.parameters[1]).toEqual({
      description: undefined,
      in: 'query',
      name: 'age',
      required: false,
      schema: {
        type: 'number',
        maximum: 55,
        minimum: 4,
      },
    })
    expect(toTest.parameters[2]).toEqual({
      description: undefined,
      in: 'query',
      name: 'array',
      required: true,
      schema: {
        type: 'array',
        minItems: 1,
        maxItems: 2,
        items: {
          nullable: true,
          type: 'string',
        },
      },
    })
  })

  it('must parse single query arg', () => {
    const toTest = spec.paths['/prefix/test-query-single'].get
    expect(toTest.operationId).toEqual('GET__prefix_test_query_single')
    expect(toTest.parameters).toHaveLength(2)
    expect(toTest.parameters[0]).toEqual({
      description: undefined,
      in: 'query',
      name: 'foo',
      required: false,
      schema: {
        type: 'string',
      },
    })
    expect(toTest.parameters[1]).toEqual({
      description: undefined,
      in: 'query',
      name: 'bar',
      required: false,
      schema: {
        maximum: 100,
        type: 'number',
      },
    })
  })
  it('must parse param type', () => {
    const toTest = spec.paths['/prefix/test-response/{name}'].get
    expect(toTest.operationId).toEqual('GET__prefix_test_response___name__')
    expect(toTest.parameters).toHaveLength(1)
    expect(toTest.parameters[0]).toEqual({
      description: undefined,
      in: 'path',
      name: 'name',
      required: true,
      schema: {
        $ref: '#/components/schemas/SwaggerNameParam',
      },
    })
    expect(spec.components.schemas.SwaggerNameParam).toEqual({
      minLength: 10,
      type: 'string',
    })
  })
  it('must parse reponse type', () => {
    const toTest = spec.paths['/prefix/test-response/{name}'].get
    expect(toTest.responses).toBeDefined()
    expect(toTest.responses).toEqual({
      '200': {
        description: 'OK',
        content: {
          '*/*': {
            schema: {
              $ref: '#/components/schemas/SwaggerTypeTest',
            },
            example: {
              name: 'Rick',
              age: 32,
              array: ['-'],
            },
          },
        },
      },
      '400': {
        description: 'Error text',
        content: {
          'text/plain': {
            schema: {
              type: 'string',
              example: 'example',
            },
          },
        },
      },
      '404': {
        description: 'Not Found',
        content: {
          '*/*': {
            schema: {
              type: 'string',
            },
            example: 'not found',
          },
        },
      },
    })
    expect(spec.components).toBeDefined()
    expect(spec.components.schemas).toBeDefined()
    expect(spec.components.schemas.SwaggerTypeTest).toBeDefined()
    expect(spec.components.schemas.SwaggerTypeTest.type).toEqual('object')
    expect(spec.components.schemas.SwaggerTypeTest.properties).toBeDefined()
    expect(spec.components.schemas.SwaggerTypeTest.properties?.age).toBeDefined()
    expect(spec.components.schemas.SwaggerTypeTest.properties?.age).toEqual({
      maximum: 55,
      minimum: 4,
      type: 'number',
    })
    expect(spec.components.schemas.SwaggerTypeTest.properties?.array).toBeDefined()
    expect(spec.components.schemas.SwaggerTypeTest.properties?.array).toEqual({
      items: {
        nullable: true,
        type: 'string',
      },
      maxItems: 2,
      minItems: 1,
      type: 'array',
    })
    expect(spec.components.schemas.SwaggerTypeTest.properties?.name).toBeDefined()
    expect(spec.components.schemas.SwaggerTypeTest.properties?.name).toEqual({
      maxLength: 20,
      minLength: 10,
      pattern: 'test',
      type: 'string',
    })
    expect(spec.components.schemas.SwaggerTypeTest.required).toEqual(['name', 'array'])
    expect(spec.components.schemas.SwaggerTypeTest.example).toEqual({
      name: 'John',
      age: 54,
      array: ['example'],
    })
    expect(spec.components.schemas.SwaggerTypeTest.title).toEqual('Type Definition')
  })
  it('must parse body by type', () => {
    const toTest = spec.paths['/prefix/postBody'].post
    expect(toTest.operationId).toEqual('POST__prefix_postBody')
    expect(toTest.requestBody).toBeDefined()
    expect(toTest.requestBody?.required).toBeFalsy()
    expect(toTest.requestBody?.content).toHaveProperty('application/json')
    expect(toTest.requestBody?.content['application/json']).toHaveProperty('schema')
    expect(toTest.requestBody?.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/SwaggerTypeTest',
    })
  })
  it('must parse body from decorator', () => {
    const toTest = spec.paths['/prefix/postBodyExplicit'].post
    expect(toTest.operationId).toEqual('POST__prefix_postBodyExplicit')
    expect(toTest.requestBody).toBeDefined()
    expect(toTest.requestBody?.required).toBeFalsy()
    expect(toTest.requestBody?.content).toHaveProperty('application/json')
    expect(toTest.requestBody?.content['application/json']).toHaveProperty('schema')
    expect(toTest.requestBody?.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/SwaggerTypeTest',
    })
  })
  it('must add header param', () => {
    const toTest = spec.paths['/prefix/withHeader'].get
    expect(toTest.parameters).toHaveLength(1)
    expect(toTest.parameters[0]).toBeDefined()
    expect(toTest.parameters[0].in).toEqual('header')
    expect(toTest.parameters[0].name).toEqual('X-Auth')
    expect(toTest.parameters[0].schema).toEqual({ type: 'string' })
  })

  it('must use custom title and version from options', () => {
    const custom = mapToSwaggerSpec(metadata, { title: 'My API', version: '2.0.0' })
    expect(custom.info.title).toBe('My API')
    expect(custom.info.version).toBe('2.0.0')
  })

  it('must include description in info when provided', () => {
    const custom = mapToSwaggerSpec(metadata, { title: 'My API', description: 'Service docs' })
    expect(custom.info).toEqual({
      title: 'My API',
      description: 'Service docs',
      version: '1.0.0',
    })
  })

  it('must omit description from info when not provided', () => {
    const custom = mapToSwaggerSpec(metadata, { title: 'My API' })
    expect('description' in custom.info).toBe(false)
  })

  it('must include servers when provided', () => {
    const servers = [
      { url: 'https://api.example.com', description: 'Production' },
      { url: 'https://staging.example.com' },
    ]
    const custom = mapToSwaggerSpec(metadata, { servers })
    expect((custom as Record<string, unknown>).servers).toEqual(servers)
  })

  it('must omit servers when not provided', () => {
    const custom = mapToSwaggerSpec(metadata)
    expect('servers' in custom).toBe(false)
  })

  it('must include contact in info when provided', () => {
    const contact = { name: 'API Team', url: 'https://example.com', email: 'api@example.com' }
    const custom = mapToSwaggerSpec(metadata, { contact })
    expect(custom.info.contact).toEqual(contact)
  })

  it('must include license in info when provided', () => {
    const license = { name: 'MIT', url: 'https://opensource.org/licenses/MIT' }
    const custom = mapToSwaggerSpec(metadata, { license })
    expect(custom.info.license).toEqual(license)
  })

  it('must include termsOfService in info when provided', () => {
    const custom = mapToSwaggerSpec(metadata, { termsOfService: 'https://example.com/tos' })
    expect(custom.info.termsOfService).toBe('https://example.com/tos')
  })

  it('must omit contact, license, termsOfService when not provided', () => {
    const custom = mapToSwaggerSpec(metadata)
    expect('contact' in custom.info).toBe(false)
    expect('license' in custom.info).toBe(false)
    expect('termsOfService' in custom.info).toBe(false)
  })

  it('must use default version when only title is provided', () => {
    const custom = mapToSwaggerSpec(metadata, { title: 'Custom Title' })
    expect(custom.info.title).toBe('Custom Title')
    expect(custom.info.version).toBe('1.0.0')
  })
})

describe('@SwaggerExclude', () => {
  const excludeApp = new Moost()
  excludeApp.adapter(freshMoostHttp())
  excludeApp.registerControllers(ExcludedController, PartialExcludeController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await excludeApp.init()
    spec = mapToSwaggerSpec(excludeApp.getControllersOverview())
  })

  it('must exclude entire controller with @SwaggerExclude on class', () => {
    expect(spec.paths['/excluded-ctrl/visible']).toBeUndefined()
  })

  it('must exclude individual handler with @SwaggerExclude on method', () => {
    expect(spec.paths['/partial-exclude/hidden']).toBeUndefined()
  })

  it('must keep non-excluded handlers visible', () => {
    expect(spec.paths['/partial-exclude/visible']).toBeDefined()
    expect(spec.paths['/partial-exclude/visible'].get).toBeDefined()
  })
})

describe('@SwaggerTag and @Description', () => {
  const tagApp = new Moost()
  tagApp.adapter(freshMoostHttp())
  tagApp.registerControllers(TaggedController, DescribedSchemaController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await tagApp.init()
    spec = mapToSwaggerSpec(tagApp.getControllersOverview())
  })

  it('must merge controller-level and handler-level tags', () => {
    const tags = spec.paths['/tagged/both-tags'].get.tags
    expect(tags).toEqual(['admin', 'users'])
  })

  it('must include only controller-level tag when handler has none', () => {
    const tags = spec.paths['/tagged/controller-tag-only'].get.tags
    expect(tags).toEqual(['admin'])
  })

  it('must set description from @Description on handler', () => {
    const endpoint = spec.paths['/tagged/described'].get
    expect(endpoint.description).toBe('Get user details')
    expect(endpoint.tags).toEqual(['admin', 'detail'])
  })

  it('must map @Label to summary and @Description to description', () => {
    const endpoint = spec.paths['/tagged/labeled'].get
    expect(endpoint.summary).toBe('Get user summary')
    expect(endpoint.description).toBe('Returns a detailed user summary including activity history')
  })

  it('must apply @SwaggerDescription to component schema', () => {
    expect(spec.components.schemas.DescribedSchema).toBeDefined()
    expect(spec.components.schemas.DescribedSchema.description).toBe('A described schema')
  })

  it('must auto-collect tags from endpoints into top-level tags', () => {
    const tagNames = spec.tags.map((t: { name: string }) => t.name)
    expect(tagNames).toContain('admin')
    expect(tagNames).toContain('users')
    expect(tagNames).toContain('detail')
  })

  it('must merge manual tags with auto-collected, manual first', () => {
    const custom = mapToSwaggerSpec(tagApp.getControllersOverview(), {
      tags: [{ name: 'admin', description: 'Admin operations' }],
    })
    const adminTag = custom.tags.find((t: { name: string }) => t.name === 'admin')
    expect(adminTag).toEqual({ name: 'admin', description: 'Admin operations' })
    const tagNames = custom.tags.map((t: { name: string }) => t.name)
    expect(tagNames).toContain('users')
    expect(tagNames.filter((n: string) => n === 'admin')).toHaveLength(1)
  })
})

describe('default status codes (the wooks runtime defaults)', () => {
  const statusApp = new Moost()
  statusApp.adapter(freshMoostHttp())
  statusApp.registerControllers(StatusCodeController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await statusApp.init()
    spec = mapToSwaggerSpec(statusApp.getControllersOverview())
  })

  it('must use status 200 for PUT when no explicit status code', () => {
    const responses = spec.paths['/status-codes/update'].put.responses
    expect(responses).toBeDefined()
    expect(responses!['200']).toBeDefined()
    expect(responses!['0']).toBeUndefined()
  })

  it('must use status 200 for DELETE with a body when no explicit status code', () => {
    const responses = spec.paths['/status-codes/remove'].delete.responses
    expect(responses).toBeDefined()
    expect(Object.keys(responses ?? {})).toEqual(['200'])
  })

  it('must use status 200 for PATCH with a body when no explicit status code', () => {
    const responses = spec.paths['/status-codes/patch'].patch.responses
    expect(Object.keys(responses ?? {})).toEqual(['200'])
  })

  it('must use status 201 for POST with a body when no explicit status code', () => {
    const responses = spec.paths['/status-codes/create'].post.responses
    expect(Object.keys(responses ?? {})).toEqual(['201'])
  })
})

describe('primitive constructor types', () => {
  const primApp = new Moost()
  primApp.adapter(freshMoostHttp())
  primApp.registerControllers(PrimitiveController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await primApp.init()
    spec = mapToSwaggerSpec(primApp.getControllersOverview())
  })

  it('must map Number to {type: "number"}', () => {
    const schema = spec.paths['/primitives/number'].get.responses!['200'].content['*/*'].schema
    expect(schema).toEqual({ type: 'number' })
  })

  it('must map Boolean to {type: "boolean"}', () => {
    const schema = spec.paths['/primitives/boolean'].get.responses!['200'].content['*/*'].schema
    expect(schema).toEqual({ type: 'boolean' })
  })

  it('must map Date to {type: "string", format: "date-time"}', () => {
    const schema = spec.paths['/primitives/date'].get.responses!['200'].content['*/*'].schema
    expect(schema).toEqual({ type: 'string', format: 'date-time' })
  })

  it('must map Array to {type: "array"} of anything', () => {
    const schema = spec.paths['/primitives/array'].get.responses!['200'].content['*/*'].schema
    expect(schema).toEqual({ type: 'array', items: {} })
  })

  it('must map Object to {type: "object"}', () => {
    const schema = spec.paths['/primitives/object'].get.responses!['200'].content['*/*'].schema
    expect(schema).toEqual({ type: 'object' })
  })
})

describe('required vs optional body', () => {
  const bodyApp = new Moost()
  bodyApp.adapter(freshMoostHttp())
  bodyApp.registerControllers(RequiredBodyController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await bodyApp.init()
    spec = mapToSwaggerSpec(bodyApp.getControllersOverview())
  })

  it('must set requestBody.required to true when @Body has no @Optional', () => {
    const reqBody = spec.paths['/required-body/required'].post.requestBody
    expect(reqBody).toBeDefined()
    expect(reqBody!.required).toBe(true)
  })

  it('must set requestBody.required to false when @Body has @Optional', () => {
    const reqBody = spec.paths['/required-body/optional'].post.requestBody
    expect(reqBody).toBeDefined()
    expect(reqBody!.required).toBe(false)
  })
})

describe('array type in response', () => {
  const arrayApp = new Moost()
  arrayApp.adapter(freshMoostHttp())
  arrayApp.registerControllers(ArrayController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await arrayApp.init()
    spec = mapToSwaggerSpec(arrayApp.getControllersOverview())
  })

  it('must resolve response with toJsonSchema class as component ref', () => {
    const schema = spec.paths['/arrays/typed-array'].get.responses!['200'].content['*/*'].schema
    expect(schema).toEqual({ $ref: '#/components/schemas/ArrayItemType' })
    expect(spec.components.schemas.ArrayItemType).toBeDefined()
    expect(spec.components.schemas.ArrayItemType.type).toBe('object')
    expect(spec.components.schemas.ArrayItemType.properties).toHaveProperty('value')
  })
})

describe('component name collision', () => {
  const collisionApp = new Moost()
  collisionApp.adapter(freshMoostHttp())
  collisionApp.registerControllers(CollisionController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await collisionApp.init()
    spec = mapToSwaggerSpec(collisionApp.getControllersOverview())
  })

  it('must disambiguate component names for different types with same name', () => {
    expect(spec.components.schemas.CollisionType).toBeDefined()
    expect(spec.components.schemas.CollisionType_1).toBeDefined()
  })

  it('must assign correct schemas to disambiguated names', () => {
    const first = spec.components.schemas.CollisionType
    const second = spec.components.schemas.CollisionType_1
    const hasAlpha = first.properties?.alpha ? first : second
    const hasBeta = first.properties?.beta ? first : second
    expect(hasAlpha.properties?.alpha).toEqual({ type: 'string' })
    expect(hasBeta.properties?.beta).toEqual({ type: 'number' })
  })

  it('must reference correct disambiguated component in each handler', () => {
    const firstRef = spec.paths['/collision/first'].get.responses!['200'].content['*/*'].schema
    const secondRef = spec.paths['/collision/second'].get.responses!['200'].content['*/*'].schema
    expect(firstRef.$ref).toBeDefined()
    expect(secondRef.$ref).toBeDefined()
    expect(firstRef.$ref).not.toBe(secondRef.$ref)
  })
})

describe('toExampleData() duck-typing', () => {
  const exApp = new Moost()
  exApp.adapter(freshMoostHttp())
  exApp.registerControllers(ExampleDataController, ExampleDataOverrideController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await exApp.init()
    spec = mapToSwaggerSpec(exApp.getControllersOverview())
  })

  it('must auto-populate example from toExampleData()', () => {
    expect(spec.components.schemas.ExampleDataType).toBeDefined()
    expect(spec.components.schemas.ExampleDataType.example).toEqual({
      name: 'Alice',
      count: 42,
    })
  })

  it('must prefer @SwaggerExample over toExampleData()', () => {
    expect(spec.components.schemas.ExampleDataWithOverride).toBeDefined()
    expect(spec.components.schemas.ExampleDataWithOverride.example).toEqual({
      name: 'Override',
      count: 99,
    })
  })
})

describe('security schemes', () => {
  const secApp = new Moost()
  secApp.adapter(freshMoostHttp())
  secApp.registerControllers(
    SecuredController,
    AllPublicController,
    MultiAuthController,
    StackedAuthController,
    ControllerSecurityController,
  )
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await secApp.init()
    spec = mapToSwaggerSpec(secApp.getControllersOverview())
  })

  it('must auto-discover securitySchemes from authTransports', () => {
    expect(spec.components.securitySchemes).toBeDefined()
    expect(spec.components.securitySchemes!.bearerAuth).toEqual({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    })
  })

  it('must auto-discover multiple security schemes from multi-transport guard', () => {
    expect(spec.components.securitySchemes!.apiKeyAuth).toEqual({
      type: 'apiKey',
      name: 'X-API-Key',
      in: 'header',
    })
  })

  it('must set per-operation security from controller authTransports', () => {
    const security = spec.paths['/secured/protected'].get.security
    expect(security).toEqual([{ bearerAuth: [] }])
  })

  it('must emit security: [] for @SwaggerPublic handler', () => {
    const security = spec.paths['/secured/public'].get.security
    expect(security).toEqual([])
  })

  it('must use @SwaggerSecurity override on handler', () => {
    const security = spec.paths['/secured/custom-security'].get.security
    expect(security).toEqual([{ customScheme: ['read', 'write'] }])
  })

  it('must emit security: [] for controller-level @SwaggerPublic', () => {
    const security = spec.paths['/all-public/open'].get.security
    expect(security).toEqual([])
  })

  it('must emit multiple security requirements for multi-transport guard', () => {
    const security = spec.paths['/multi-auth/multi'].get.security
    expect(security).toEqual([{ bearerAuth: [] }, { apiKeyAuth: [] }])
  })

  it('must AND-combine security requirements for stacked guards', () => {
    const security = spec.paths['/stacked-auth/both'].get.security
    expect(security).toEqual([{ bearerAuth: [], apiKeyAuth: [] }])
  })

  it('must discover securitySchemes from every stacked guard', () => {
    expect(spec.components.securitySchemes!.bearerAuth).toBeDefined()
    expect(spec.components.securitySchemes!.apiKeyAuth).toBeDefined()
  })

  it('must use controller-level @SwaggerSecurity', () => {
    const security = spec.paths['/ctrl-security/inherited'].get.security
    expect(security).toEqual([{ oauth2: ['read'] }])
  })

  it('must allow handler @SwaggerPublic to override controller @SwaggerSecurity', () => {
    const security = spec.paths['/ctrl-security/override-public'].get.security
    expect(security).toEqual([])
  })

  it('must omit security for endpoints with no auth configuration', () => {
    const noAuthApp = new Moost()
    noAuthApp.adapter(freshMoostHttp())
    noAuthApp.registerControllers(PrimitiveController)
    return noAuthApp.init().then(() => {
      const noAuthSpec = mapToSwaggerSpec(noAuthApp.getControllersOverview())
      const endpoint = noAuthSpec.paths['/primitives/number'].get
      expect(endpoint.security).toBeUndefined()
    })
  })

  it('must merge manual securitySchemes from options with auto-discovered', () => {
    const customSpec = mapToSwaggerSpec(secApp.getControllersOverview(), {
      securitySchemes: {
        myCustom: { type: 'http', scheme: 'digest' },
      },
    })
    expect(customSpec.components.securitySchemes!.myCustom).toEqual({
      type: 'http',
      scheme: 'digest',
    })
    expect(customSpec.components.securitySchemes!.bearerAuth).toBeDefined()
  })

  it('must set global security from options', () => {
    const globalSecSpec = mapToSwaggerSpec(secApp.getControllersOverview(), {
      security: [{ bearerAuth: [] }],
    })
    expect(globalSecSpec.security).toEqual([{ bearerAuth: [] }])
  })

  it('must not include securitySchemes when no auth is configured', () => {
    const noAuthApp = new Moost()
    noAuthApp.adapter(freshMoostHttp())
    noAuthApp.registerControllers(PrimitiveController)
    return noAuthApp.init().then(() => {
      const noAuthSpec = mapToSwaggerSpec(noAuthApp.getControllersOverview())
      expect(noAuthSpec.components.securitySchemes).toBeUndefined()
    })
  })
})

describe('OpenAPI 3.1 support', () => {
  let spec31: ReturnType<typeof mapToSwaggerSpec>
  let spec30: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    spec31 = mapToSwaggerSpec(metadata, { openapiVersion: '3.1' })
    spec30 = mapToSwaggerSpec(metadata)
  })

  it('must set openapi version to 3.1.0', () => {
    expect(spec31.openapi).toBe('3.1.0')
  })

  it('must default to 3.0.0 when openapiVersion is not set', () => {
    expect(spec30.openapi).toBe('3.0.0')
  })

  it('must convert nullable to type array in component schemas', () => {
    const arrayItems = spec31.components.schemas.SwaggerTypeTest?.properties?.array?.items
    expect(arrayItems).toBeDefined()
    const items = arrayItems as { type?: string | string[]; nullable?: boolean }
    expect(items.nullable).toBeUndefined()
    expect(items.type).toEqual(['string', 'null'])
  })

  it('must preserve nullable in 3.0 mode', () => {
    const arrayItems = spec30.components.schemas.SwaggerTypeTest?.properties?.array?.items
    expect(arrayItems).toBeDefined()
    const items = arrayItems as { type?: string; nullable?: boolean }
    expect(items.nullable).toBe(true)
    expect(items.type).toBe('string')
  })

  it('must not alter non-nullable schemas in 3.1 mode', () => {
    const nameSchema = spec31.components.schemas.SwaggerTypeTest?.properties?.name
    expect(nameSchema).toBeDefined()
    expect(nameSchema!.type).toBe('string')
    expect((nameSchema as { nullable?: boolean }).nullable).toBeUndefined()
  })

  it('must convert nullable in inline response schemas', () => {
    const queryParams = spec31.paths['/prefix/test-query'].get.parameters
    const arrayParam = queryParams.find((p) => p.name === 'array')
    expect(arrayParam).toBeDefined()
    const items = arrayParam!.schema.items as { type?: string | string[]; nullable?: boolean }
    expect(items.nullable).toBeUndefined()
    expect(items.type).toEqual(['string', 'null'])
  })

  it('must preserve all other schema properties in 3.1 mode', () => {
    const schema = spec31.components.schemas.SwaggerTypeTest
    expect(schema.type).toBe('object')
    expect(schema.required).toEqual(['name', 'array'])
    expect(schema.properties?.name?.minLength).toBe(10)
    expect(schema.properties?.name?.maxLength).toBe(20)
    expect(schema.properties?.age?.minimum).toBe(4)
    expect(schema.properties?.age?.maximum).toBe(55)
  })
})

describe('@SwaggerDeprecated', () => {
  const depApp = new Moost()
  depApp.adapter(freshMoostHttp())
  depApp.registerControllers(DeprecatedController, PartialDeprecatedController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await depApp.init()
    spec = mapToSwaggerSpec(depApp.getControllersOverview())
  })

  it('must mark all endpoints as deprecated when controller has @SwaggerDeprecated', () => {
    expect(spec.paths['/deprecated-ctrl/old'].get.deprecated).toBe(true)
  })

  it('must mark individual handler as deprecated with @SwaggerDeprecated on method', () => {
    expect(spec.paths['/partial-deprecated/legacy'].get.deprecated).toBe(true)
  })

  it('must not mark non-deprecated handler as deprecated', () => {
    expect(spec.paths['/partial-deprecated/current'].get.deprecated).toBeUndefined()
  })
})

describe('operationId customization', () => {
  const opIdApp = new Moost()
  opIdApp.adapter(freshMoostHttp())
  opIdApp.registerControllers(OperationIdController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await opIdApp.init()
    spec = mapToSwaggerSpec(opIdApp.getControllersOverview())
  })

  it('must use @SwaggerOperationId when provided', () => {
    expect(spec.paths['/op-id/items'].get.operationId).toBe('listItems')
  })

  it('must fall back to @Id when no @SwaggerOperationId', () => {
    expect(spec.paths['/op-id/items/{id}'].get.operationId).toBe('findItem')
  })

  it('must prefer @SwaggerOperationId over @Id', () => {
    expect(spec.paths['/op-id/override'].get.operationId).toBe('createItem')
  })

  it('must auto-generate operationId when neither decorator is set', () => {
    expect(spec.paths['/op-id/auto'].get.operationId).toBe('GET__op_id_auto')
  })
})

describe('response headers', () => {
  const headerApp = new Moost()
  headerApp.adapter(freshMoostHttp())
  headerApp.registerControllers(ResponseHeadersController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await headerApp.init()
    spec = mapToSwaggerSpec(headerApp.getControllersOverview())
  })

  it('must emit headers on response with description, required, and schema', () => {
    const response = spec.paths['/response-headers/paginated'].get.responses!['200']
    expect(response.headers).toBeDefined()
    expect(response.headers!['X-Total-Count']).toEqual({
      description: 'Total number of items',
      required: true,
      schema: { type: 'number' },
    })
    expect(response.headers!['X-Page-Size']).toEqual({
      description: 'Items per page',
      schema: { type: 'number' },
    })
  })

  it('must emit header with example', () => {
    const response = spec.paths['/response-headers/rate-limited'].get.responses!['200']
    expect(response.headers).toBeDefined()
    expect(response.headers!['X-Rate-Limit']).toEqual({
      schema: { type: 'number' },
      example: 100,
    })
  })

  it('must not emit headers when none are declared', () => {
    const response = spec.paths['/response-headers/no-headers'].get.responses!['200']
    expect(response.headers).toBeUndefined()
  })
})

describe('multiple content types per status code', () => {
  const mcApp = new Moost()
  mcApp.adapter(freshMoostHttp())
  mcApp.registerControllers(MultiContentTypeController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await mcApp.init()
    spec = mapToSwaggerSpec(mcApp.getControllersOverview())
  })

  it('must merge multiple content types under the same status code', () => {
    const response = spec.paths['/multi-content/dual'].get.responses!['200']
    expect(response).toBeDefined()
    expect(response.content['application/json']).toBeDefined()
    expect(response.content['application/xml']).toBeDefined()
    expect(response.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/SwaggerTypeTest',
    })
    expect(response.content['application/xml'].schema).toEqual({
      type: 'string',
    })
  })
})

describe('externalDocs', () => {
  const edApp = new Moost()
  edApp.adapter(freshMoostHttp())
  edApp.registerControllers(ExternalDocsController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await edApp.init()
    spec = mapToSwaggerSpec(edApp.getControllersOverview())
  })

  it('must emit externalDocs with url and description on operation', () => {
    const op = spec.paths['/ext-docs/with-description'].get
    expect(op.externalDocs).toEqual({
      url: 'https://example.com/docs/list',
      description: 'Full list documentation',
    })
  })

  it('must emit externalDocs with url only on operation', () => {
    const op = spec.paths['/ext-docs/url-only'].get
    expect(op.externalDocs).toEqual({
      url: 'https://example.com/docs/item',
    })
  })

  it('must not emit externalDocs when not declared', () => {
    const op = spec.paths['/ext-docs/none'].get
    expect(op.externalDocs).toBeUndefined()
  })

  it('must emit spec-level externalDocs from options', () => {
    const specWithDocs = mapToSwaggerSpec(edApp.getControllersOverview(), {
      externalDocs: { url: 'https://example.com/api', description: 'API docs' },
    })
    expect(specWithDocs.externalDocs).toEqual({
      url: 'https://example.com/api',
      description: 'API docs',
    })
  })

  it('must emit tag-level externalDocs from options', () => {
    const specWithTags = mapToSwaggerSpec(edApp.getControllersOverview(), {
      tags: [
        {
          name: 'Users',
          description: 'User ops',
          externalDocs: { url: 'https://example.com/users' },
        },
      ],
    })
    const usersTag = specWithTags.tags.find((t: { name: string }) => t.name === 'Users')
    expect(usersTag).toBeDefined()
    expect(usersTag!.externalDocs).toEqual({ url: 'https://example.com/users' })
  })
})

describe('discriminator ($defs hoisting)', () => {
  const discApp = new Moost()
  discApp.adapter(freshMoostHttp())
  discApp.registerControllers(DiscriminatorController)
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await discApp.init()
    spec = mapToSwaggerSpec(discApp.getControllersOverview())
  })

  it('must hoist $defs into component schemas', () => {
    expect(spec.components.schemas['Dog']).toBeDefined()
    expect(spec.components.schemas['Cat']).toBeDefined()
  })

  it('must rewrite oneOf $refs from $defs to components', () => {
    const schema = spec.components.schemas['CatOrDog']
    expect(schema.oneOf).toEqual([
      { $ref: '#/components/schemas/Dog' },
      { $ref: '#/components/schemas/Cat' },
    ])
  })

  it('must rewrite discriminator mapping to component refs', () => {
    const schema = spec.components.schemas['CatOrDog']
    expect(schema.discriminator).toEqual({
      propertyName: 'petType',
      mapping: {
        dog: '#/components/schemas/Dog',
        cat: '#/components/schemas/Cat',
      },
    })
  })

  it('must strip $defs from the stored component schema', () => {
    const schema = spec.components.schemas['CatOrDog']
    expect(schema.$defs).toBeUndefined()
  })

  it('must preserve hoisted schema content', () => {
    const dog = spec.components.schemas['Dog']
    expect(dog.properties!.petType).toEqual({ enum: ['dog'], type: 'string' })
    expect(dog.properties!.name).toEqual({ type: 'string' })
    expect(dog.properties!.isHunt).toEqual({ type: 'boolean' })
    expect(dog.required).toEqual(['petType', 'name', 'isHunt'])
  })

  it('must use component ref in response', () => {
    const response = spec.paths['/discriminator/pet'].get.responses!['200']
    expect(response.content['*/*'].schema).toEqual({
      $ref: '#/components/schemas/CatOrDog',
    })
  })

  it('must rewrite refs to sibling defs inside hoisted defs', () => {
    const root = spec.components.schemas['OwnerWithAddress']
    expect(root.$defs).toBeUndefined()
    expect(root.properties!.owner).toEqual({ $ref: '#/components/schemas/Owner' })
    const owner = spec.components.schemas['Owner']
    expect(owner).toBeDefined()
    // Owner has no own $defs but references the sibling def Address —
    // the ref must point to the final hoisted location, not '#/$defs/Address'
    expect(owner.properties!.address).toEqual({ $ref: '#/components/schemas/Address' })
    expect(spec.components.schemas['Address']).toBeDefined()
  })

  it('must hoist $defs from array items (nested)', () => {
    const schema = spec.components.schemas['CatOrDogList']
    expect(schema.$defs).toBeUndefined()
    expect(schema.type).toBe('array')
    expect(schema.items).toEqual({
      oneOf: [{ $ref: '#/components/schemas/Dog' }, { $ref: '#/components/schemas/Cat' }],
      discriminator: {
        propertyName: 'petType',
        mapping: {
          dog: '#/components/schemas/Dog',
          cat: '#/components/schemas/Cat',
        },
      },
    })
  })
})

describe('@SwaggerLink', () => {
  const linkApp = new Moost()
  linkApp.adapter(freshMoostHttp())
  linkApp.registerControllers(
    LinkByOperationIdController,
    LinkByHandlerRefController,
    MultiLinkController,
    LinkStatusCodeController,
  )
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await linkApp.init()
    spec = mapToSwaggerSpec(linkApp.getControllersOverview())
  })

  it('must emit link with operationId on default status code', () => {
    const response = spec.paths['/link-opid/users'].post.responses!['201']
    expect(response).toBeDefined()
    expect(response.links).toBeDefined()
    expect(response.links!['GetUser']).toEqual({
      operationId: 'getUser',
      parameters: { userId: '$response.body#/id' },
      description: 'Get the created user',
    })
  })

  it('must resolve handler reference to operationId', () => {
    const response = spec.paths['/link-ref/items'].post.responses!['201']
    expect(response).toBeDefined()
    expect(response.links).toBeDefined()
    expect(response.links!['GetItem']).toEqual({
      operationId: 'getItemById',
      parameters: { itemId: '$response.body#/itemId' },
    })
  })

  it('must emit multiple links on same response', () => {
    const response = spec.paths['/multi-link/users'].post.responses!['201']
    expect(response).toBeDefined()
    expect(response.links).toBeDefined()
    expect(Object.keys(response.links!)).toHaveLength(2)
    expect(response.links!['GetUser']).toEqual({
      operationId: 'getUser',
      parameters: { userId: '$response.body#/id' },
    })
    expect(response.links!['ListUserOrders']).toEqual({
      operationId: 'listOrders',
      parameters: { userId: '$response.body#/id' },
    })
  })

  it('must attach links to correct status codes', () => {
    const r201 = spec.paths['/link-status/upsert'].post.responses!['201']
    const r200 = spec.paths['/link-status/upsert'].post.responses!['200']
    expect(r201.links).toBeDefined()
    expect(r201.links!['GetCreated']).toEqual({
      operationId: 'getCreated',
      parameters: { id: '$response.body#/id' },
    })
    expect(r200.links).toBeDefined()
    expect(r200.links!['GetUpdated']).toEqual({
      operationId: 'getUpdated',
      parameters: { id: '$response.body#/id' },
    })
  })

  it('must not emit links when none are declared', () => {
    const response = spec.paths['/link-opid/users/{id}'].get.responses
    if (response) {
      for (const entry of Object.values(response)) {
        expect(entry.links).toBeUndefined()
      }
    }
  })
})

describe('@SwaggerCallback', () => {
  const cbApp = new Moost()
  cbApp.adapter(freshMoostHttp())
  cbApp.registerControllers(
    CallbackBasicController,
    CallbackCustomController,
    CallbackMultiController,
  )
  let spec: ReturnType<typeof mapToSwaggerSpec>

  beforeAll(async () => {
    await cbApp.init()
    spec = mapToSwaggerSpec(cbApp.getControllersOverview())
  })

  it('must emit callback with schema-resolved request body', () => {
    const op = spec.paths['/callback-basic/subscribe'].post
    expect(op.callbacks).toBeDefined()
    expect(op.callbacks!['onEvent']).toBeDefined()
    const pathItem = op.callbacks!['onEvent']['{$request.body#/callbackUrl}']
    expect(pathItem).toBeDefined()
    expect(pathItem.post).toBeDefined()
    expect(pathItem.post.description).toBe('Event notification sent to subscriber')
    expect(pathItem.post.requestBody).toEqual({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/EventPayload' },
        },
      },
    })
    expect(pathItem.post.responses).toEqual({
      '200': { description: 'OK' },
    })
  })

  it('must support custom method, content type, and response status', () => {
    const op = spec.paths['/callback-custom/register'].post
    expect(op.callbacks).toBeDefined()
    const pathItem = op.callbacks!['onStatus']['{$request.body#/hookUrl}']
    expect(pathItem).toBeDefined()
    expect(pathItem.put).toBeDefined()
    expect(pathItem.put.requestBody).toEqual({
      content: {
        'text/plain': {
          schema: { type: 'string' },
        },
      },
    })
    expect(pathItem.put.responses).toEqual({
      '204': { description: 'Acknowledged' },
    })
  })

  it('must emit multiple callbacks on same handler', () => {
    const op = spec.paths['/callback-multi/watch'].post
    expect(op.callbacks).toBeDefined()
    expect(Object.keys(op.callbacks!)).toHaveLength(2)
    expect(op.callbacks!['onCreate']).toBeDefined()
    expect(op.callbacks!['onDelete']).toBeDefined()
  })

  it('must not emit callbacks when none are declared', () => {
    const op = spec.paths['/callback-basic/subscribe'].post
    // The handler has callbacks, but let's check another app with no callbacks
    const noCallbackApp = new Moost()
    noCallbackApp.adapter(freshMoostHttp())
    noCallbackApp.registerControllers(PrimitiveController)
    return noCallbackApp.init().then(() => {
      const noCallbackSpec = mapToSwaggerSpec(noCallbackApp.getControllersOverview())
      const endpoint = noCallbackSpec.paths['/primitives/number'].get
      expect(endpoint.callbacks).toBeUndefined()
    })
  })
})
