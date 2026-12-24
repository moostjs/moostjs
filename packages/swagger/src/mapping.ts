import { getDefaultHttpStatus } from '@wooksjs/event-http'
import type { TControllerOverview } from 'moost'

import type { TFunction } from './common-types'
import type {
  TSwaggerConfigType,
  TSwaggerExternalDocs,
  TSwaggerLinkConfig,
  TSwaggerMate,
  TSwaggerResponseHeader,
  TSwaggerSecurityRequirement,
  TSwaggerSecurityScheme,
} from './swagger.mate'
import { getSwaggerMate } from './swagger.mate'

interface TOpenApiLink {
  operationId?: string
  operationRef?: string
  parameters?: Record<string, string>
  requestBody?: string
  description?: string
  server?: { url: string; description?: string }
}

interface TEndpointSpec {
  summary?: string
  tags: string[]
  operationId?: string
  description?: string
  deprecated?: boolean
  responses?: Record<
    string,
    {
      description?: string
      headers?: Record<
        string,
        { description?: string; required?: boolean; schema: TSwaggerSchema; example?: unknown }
      >
      content: Record<string, { schema: TSwaggerSchema; example?: unknown }>
      links?: Record<string, TOpenApiLink>
    }
  >
  parameters: {
    name: string
    in: string
    description?: string
    required: boolean
    schema: TSwaggerSchema
  }[]
  requestBody?: {
    required?: boolean
    content: Record<string, { schema: TSwaggerSchema }>
  }
  externalDocs?: TSwaggerExternalDocs
  security?: TSwaggerSecurityRequirement[]
  callbacks?: Record<string, Record<string, Record<string, unknown>>>
}

export interface TSwaggerOptions {
  title?: string
  description?: string
  version?: string
  contact?: { name?: string; url?: string; email?: string }
  license?: { name: string; url?: string }
  termsOfService?: string
  cors?: boolean | string
  servers?: { url: string; description?: string }[]
  tags?: { name: string; description?: string; externalDocs?: TSwaggerExternalDocs }[]
  externalDocs?: TSwaggerExternalDocs
  openapiVersion?: '3.0' | '3.1'
  securitySchemes?: Record<string, TSwaggerSecurityScheme>
  security?: TSwaggerSecurityRequirement[]
}

export interface TSwaggerSchema {
  type?: string | string[]
  $ref?: string
  title?: string
  description?: string
  format?: string
  default?: unknown
  enum?: (string | null)[]
  nullable?: boolean
  readOnly?: boolean
  writeOnly?: boolean
  example?: unknown
  minLength?: number
  maxLength?: number
  pattern?: string
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  exclusiveMaximum?: number
  multipleOf?: number
  items?: TSwaggerSchema | TSwaggerSchema[]
  minItems?: number
  maxItems?: number
  uniqueItems?: boolean
  properties?: Record<string, TSwaggerSchema>
  additionalProperties?: boolean | TSwaggerSchema
  required?: string[]
  allOf?: TSwaggerSchema[]
  anyOf?: TSwaggerSchema[]
  oneOf?: TSwaggerSchema[]
  not?: TSwaggerSchema
  const?: unknown
  discriminator?: { propertyName: string; mapping?: Record<string, string> }
  $defs?: Record<string, TSwaggerSchema>
}

interface SchemaEnsureResult {
  schema: TSwaggerSchema
  ref?: string
  componentName?: string
  isComponent: boolean
}

type SchemaResolution =
  | {
      kind: 'component'
      schema: TSwaggerSchema
      typeRef: object
      suggestedName?: string
    }
  | {
      kind: 'inline'
      schema: TSwaggerSchema
    }

const globalSchemas: Record<string, TSwaggerSchema> = {}
let schemaRefs = new WeakMap<object, string>()
const nameToType = new Map<string, object>()
/** Component name → {@link schemaIdentity} of the schema it was given to. */
const nameToIdentity = new Map<string, string>()

type THandlerOverview = TControllerOverview['handlers'][number]

/**
 * The operations an `@All()` route is documented as where no route takes that one method: a path
 * item has no key for "any method".
 */
const ALL_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/**
 * Each controller's HTTP operations. A WebSocket upgrade is not one OpenAPI can describe. An
 * `@All()` route never stands for a method that has a route of its own (documented or not).
 */
function httpOperations(
  metadata: TControllerOverview[],
): Map<TControllerOverview, THandlerOverview[]> {
  const methodOf = (handler: THandlerOverview) =>
    (handler.handler as THandlerOverview['handler'] & { method?: string }).method
  const operation = (method: string | undefined, handler: THandlerOverview) =>
    `${method || 'GET'} ${handler.registeredAs[0].path}`
  const routes = metadata.map((controller) =>
    controller.handlers.filter(
      (h) => h.handler.type === 'HTTP' && methodOf(h) !== 'UPGRADE' && h.registeredAs.length > 0,
    ),
  )
  const taken = new Set(
    routes.flat().flatMap((h) => (methodOf(h) === '*' ? [] : [operation(methodOf(h), h)])),
  )
  return new Map(
    metadata.map((controller, i) => [
      controller,
      routes[i].flatMap((handler) =>
        methodOf(handler) === '*'
          ? ALL_METHODS.filter((method) => !taken.has(operation(method, handler))).map(
              (method) => ({
                ...handler,
                handler: { ...handler.handler, method },
              }),
            )
          : [handler],
      ),
    ]),
  )
}

export function mapToSwaggerSpec(metadata: TControllerOverview[], options?: TSwaggerOptions) {
  resetSchemaRegistry()

  const is31 = options?.openapiVersion === '3.1'

  const collectedSecuritySchemes: Record<string, TSwaggerSecurityScheme> = {
    ...options?.securitySchemes,
  }

  const swaggerSpec = {
    openapi: is31 ? '3.1.0' : '3.0.0',
    info: {
      title: options?.title || 'API Documentation',
      ...(options?.description ? { description: options.description } : {}),
      version: options?.version || '1.0.0',
      ...(options?.contact ? { contact: options.contact } : {}),
      ...(options?.license ? { license: options.license } : {}),
      ...(options?.termsOfService ? { termsOfService: options.termsOfService } : {}),
    },
    paths: {} as Record<string, Record<string, TEndpointSpec>>,
    tags: [] as { name: string; description?: string; externalDocs?: TSwaggerExternalDocs }[],
    ...(options?.servers?.length ? { servers: options.servers } : {}),
    ...(options?.externalDocs ? { externalDocs: options.externalDocs } : {}),
    ...(options?.security ? { security: options.security } : {}),
    components: {
      schemas: globalSchemas,
    } as {
      schemas: typeof globalSchemas
      securitySchemes?: Record<string, TSwaggerSecurityScheme>
    },
  }

  const operationIds = new Set<string>()
  /** An id is unique in a document: a repeated `id` gives way to the generated one. */
  const uniqueOperationId = (id: string | undefined, generated: string) => {
    let unique = id && !operationIds.has(id) ? id : generated
    for (let i = 1; operationIds.has(unique); i++) {
      unique = `${generated}_${i}`
    }
    operationIds.add(unique)
    return unique
  }

  const deferredLinks: {
    endpointSpec: TEndpointSpec
    httpMethod: string
    config: TSwaggerLinkConfig
  }[] = []

  const operations = httpOperations(metadata)

  for (const controller of metadata) {
    const cmeta = controller.meta as (TControllerOverview['meta'] & TSwaggerMate) | undefined
    if (cmeta?.swaggerExclude) {
      continue
    }

    const controllerTags = cmeta?.swaggerTags || []

    for (const handler of operations.get(controller)!) {
      const hmeta = handler.meta as (TControllerOverview['meta'] & TSwaggerMate) | undefined
      const hh = handler.handler as typeof handler.handler & { method?: string }
      if (hmeta?.swaggerExclude) {
        continue
      }

      const uniqueParams: Record<string, TEndpointSpec['parameters'][number] | undefined> = {}

      const handlerPath = handler.registeredAs[0].path
      const handlerMethod = hh.method?.toLowerCase() || 'get'
      const handlerSummary = (hmeta as { label?: string } | undefined)?.label
      const handlerDescription = hmeta?.swaggerDescription || hmeta?.description
      const handlerTags = [...controllerTags, ...(hmeta?.swaggerTags || [])]

      if (!swaggerSpec.paths[handlerPath]) {
        swaggerSpec.paths[handlerPath] = {}
      }

      let responses: TEndpointSpec['responses'] | undefined

      if (hmeta?.swaggerResponses) {
        for (const [code, responseEntry] of Object.entries(hmeta.swaggerResponses)) {
          const contents = Object.entries(responseEntry.content).map(([contentType, conf]) => ({
            contentType,
            example: conf.example,
            schema: resolveSwaggerSchemaFromConfig(conf.response),
          }))
          const newCode =
            code === '0'
              ? getDefaultStatusCode(
                  handlerMethod,
                  // a type without a schema and an unknown `Promise` result are bodies too
                  !!hmeta.returnType ||
                    contents.some((c) => c.schema) ||
                    Object.values(responseEntry.content).some(
                      (conf) => typeof conf.response === 'function',
                    ),
                )
              : code
          const resolvedHeaders = responseEntry.headers
            ? resolveResponseHeaders(responseEntry.headers)
            : undefined
          if (!responseEntry.description && !resolvedHeaders && !contents.some((c) => c.schema)) {
            continue
          }
          responses ??= {}
          const response = (responses[newCode] ??= {
            description: responseEntry.description || defaultStatusDescription(Number(newCode)),
            content: {},
          })
          for (const { contentType, example, schema } of contents) {
            if (schema) {
              // beside the schema: nothing may stand next to its `$ref`
              response.content[contentType] =
                example === undefined ? { schema } : { schema, example }
            }
          }
          if (resolvedHeaders) {
            response.headers = resolvedHeaders
          }
        }
      }

      // Fall back to return type for the success response that has no explicit schema
      const defaultCode = getDefaultStatusCode(handlerMethod)
      const documented = Object.keys(responses?.[defaultCode]?.content ?? {}).length > 0
      if (!documented && hmeta?.returnType) {
        const ensured = ensureSchema(hmeta.returnType)
        const schema = toSchemaOrRef(ensured)
        if (schema) {
          responses = responses || {}
          responses[defaultCode] = {
            description: defaultStatusDescription(Number(defaultCode)),
            ...responses[defaultCode],
            content: {
              '*/*': {
                schema,
              },
            },
          }
        }
      }

      // An operation must have a response
      responses ??= {
        [defaultCode]: { description: defaultStatusDescription(Number(defaultCode)), content: {} },
      }

      let reqBodyRequired = true
      const bodyContent: Record<string, { schema: TSwaggerSchema }> = {}

      if (hmeta?.swaggerRequestBody) {
        for (const [contentType, type] of Object.entries(hmeta.swaggerRequestBody)) {
          const schema = resolveSwaggerSchemaFromConfig(type)
          if (schema) {
            bodyContent[contentType] = { schema }
          }
        }
      }

      // A route registered again replaces the operation, and frees its id
      operationIds.delete(swaggerSpec.paths[handlerPath][handlerMethod]?.operationId ?? '')
      swaggerSpec.paths[handlerPath][handlerMethod] = {
        summary: handlerSummary,
        description: handlerDescription,
        operationId: uniqueOperationId(
          hmeta?.swaggerOperationId || (hmeta as { id?: string } | undefined)?.id,
          `${handlerMethod.toUpperCase()}_${handlerPath
            .replaceAll(/\//g, '_')
            .replaceAll(/[{}]/g, '__')
            .replaceAll(/[^\dA-Za-z]/g, '_')}`,
        ),
        tags: handlerTags,
        parameters: [],
        responses,
      }

      const endpointSpec = swaggerSpec.paths[handlerPath][handlerMethod]

      if (hmeta?.swaggerDeprecated || cmeta?.swaggerDeprecated) {
        endpointSpec.deprecated = true
      }

      if (hmeta?.swaggerExternalDocs) {
        endpointSpec.externalDocs = hmeta.swaggerExternalDocs
      }

      const opSecurity = resolveOperationSecurity(cmeta, hmeta, collectedSecuritySchemes)
      if (opSecurity !== undefined) {
        endpointSpec.security = opSecurity
      }

      if (hmeta?.swaggerLinks?.length) {
        for (const linkConfig of hmeta.swaggerLinks) {
          deferredLinks.push({ endpointSpec, httpMethod: handlerMethod, config: linkConfig })
        }
      }

      if (hmeta?.swaggerCallbacks?.length) {
        endpointSpec.callbacks = endpointSpec.callbacks || {}
        for (const cb of hmeta.swaggerCallbacks) {
          const method = (cb.method || 'post').toLowerCase()
          const contentType = cb.contentType || 'application/json'
          const status = String(cb.responseStatus || 200)
          const responseDesc = cb.responseDescription || 'OK'

          const pathItem: Record<string, unknown> = {
            responses: {
              [status]: { description: responseDesc },
            },
          }

          if (cb.description) {
            pathItem.description = cb.description
          }

          if (cb.requestBody) {
            const schema = resolveSwaggerSchemaFromConfig(cb.requestBody)
            if (schema) {
              pathItem.requestBody = {
                content: {
                  [contentType]: { schema },
                },
              }
            }
          }

          endpointSpec.callbacks[cb.name] = {
            [cb.expression]: {
              [method]: pathItem,
            },
          }
        }
      }

      function addParam(param: TEndpointSpec['parameters'][number]) {
        if (param.in === 'path') {
          param.required = true // OpenAPI allows nothing else
        }
        const key = `${param.in}//${param.name}`
        if (uniqueParams[key]) {
          uniqueParams[key]!.description = param.description ?? uniqueParams[key]!.description
          uniqueParams[key]!.required = param.required
          uniqueParams[key]!.schema = param.schema ?? uniqueParams[key]!.schema
        } else {
          uniqueParams[key] = param
          endpointSpec.parameters.push(param)
        }
      }

      const describedParams = [...(cmeta?.swaggerParams || []), ...(hmeta?.swaggerParams || [])]

      /** A parameter the handler takes: `@SwaggerParam` wins, what it leaves out is inferred. */
      function addHandlerParam(param: TEndpointSpec['parameters'][number]) {
        for (const described of describedParams) {
          if (described.in === param.in && described.name === param.name) {
            param.description = described.description ?? param.description
            param.required = described.required ?? param.required
            param.schema = resolveSwaggerSchemaFromConfig(described.type) ?? param.schema
          }
        }
        addParam(param)
      }

      for (const param of describedParams) {
        addParam({
          name: param.name,
          in: param.in,
          description: param.description,
          required: !!param.required,
          schema: resolveSwaggerSchemaFromConfig(param.type) || { type: 'string' },
        })
      }

      for (const paramName of handler.registeredAs[0].args) {
        const paramIndex = handler.meta.params.findIndex(
          (param) => param.paramSource === 'ROUTE' && param.paramName === paramName,
        )
        const paramMeta = handler.meta.params[paramIndex]
        const ensured = ensureSchema(paramMeta?.type)
        const schema = toSchemaOrRef(ensured) || { type: 'string' }

        addHandlerParam({
          name: paramName,
          in: 'path',
          description: paramMeta ? paramMeta.description : undefined,
          required: true,
          schema,
        })
      }

      for (const paramMeta of handler.meta.params) {
        if (paramMeta.paramSource && ['QUERY_ITEM', 'QUERY'].includes(paramMeta.paramSource)) {
          const ensured = ensureSchema(paramMeta.type)
          if (paramMeta.paramSource === 'QUERY_ITEM') {
            const schema = toSchemaOrRef(ensured)
            const normalized = schema ? normalizeQueryParamSchema(schema) : undefined
            addHandlerParam({
              name: paramMeta.paramName || '',
              in: 'query',
              description: paramMeta.description,
              required: !paramMeta.optional,
              schema: normalized || { type: 'string' },
            })
          } else if (paramMeta.paramSource === 'QUERY') {
            const schema = ensured?.schema
            if (schema?.type === 'object' && schema.properties) {
              const requiredProps = new Set(schema.required || [])
              for (const [key, value] of Object.entries(schema.properties)) {
                const propertySchema = cloneSchema(value)
                const normalizedProperty = normalizeQueryParamSchema(propertySchema)
                if (normalizedProperty) {
                  addHandlerParam({
                    name: key,
                    in: 'query',
                    description: (normalizedProperty as { description?: string }).description,
                    required: !paramMeta.optional && requiredProps.has(key),
                    schema: normalizedProperty,
                  })
                }
              }
            } else if (ensured) {
              const schema = toSchemaOrRef(ensured)
              const normalized = schema ? normalizeQueryParamSchema(schema) : undefined
              addHandlerParam({
                name: paramMeta.paramName || '',
                in: 'query',
                description: paramMeta.description,
                required: !paramMeta.optional,
                schema: normalized || { type: 'string' },
              })
            }
          }
        }
        const upload = uploadContent(paramMeta.paramSource, paramMeta.paramName)
        if (upload) {
          for (const [contentType, schema] of Object.entries(upload)) {
            bodyContent[contentType] ??= { schema }
          }
          reqBodyRequired = true
        }
        if (paramMeta.paramSource === 'BODY') {
          const ensured = ensureSchema(paramMeta.type)
          const schema = toSchemaOrRef(ensured)
          if (schema) {
            const contentType = inferBodyContentType(schema, ensured?.schema)
            if (!bodyContent[contentType]) {
              bodyContent[contentType] = { schema }
            }
            reqBodyRequired = !paramMeta.optional
          }
        }
      }

      const bodyEntries = Object.entries(bodyContent).filter(
        (entry) => entry[1] && entry[1].schema !== undefined,
      )
      if (bodyEntries.length > 0) {
        const content: Record<string, { schema: TSwaggerSchema }> = {}
        for (const [contentType, { schema }] of bodyEntries) {
          content[contentType] = { schema }
        }
        endpointSpec.requestBody = {
          content,
          required: reqBodyRequired,
        }
      }
    }
  }

  // Resolve deferred links: build operationId lookup then attach links to response entries
  if (deferredLinks.length > 0) {
    const handlerOpIds = new Map<TFunction, Map<string, string>>()
    for (const [controller, handlers] of operations) {
      for (const handler of handlers) {
        const hh = handler.handler as typeof handler.handler & { method?: string }
        const path = handler.registeredAs[0].path
        const method = hh.method?.toLowerCase() || 'get'
        const opId = swaggerSpec.paths[path]?.[method]?.operationId
        if (opId) {
          if (!handlerOpIds.has(controller.type)) {
            handlerOpIds.set(controller.type, new Map())
          }
          const methodMap = handlerOpIds.get(controller.type)
          methodMap?.set(handler.method, opId)
        }
      }
    }

    for (const { endpointSpec, httpMethod, config } of deferredLinks) {
      const statusCode =
        config.statusCode === 0
          ? String(defaultLinkStatus(endpointSpec, httpMethod))
          : String(config.statusCode)

      const link: TOpenApiLink = {}

      if (config.handler) {
        const [ctrlClass, methodName] = config.handler
        const resolvedId = handlerOpIds.get(ctrlClass)?.get(methodName)
        if (!resolvedId) {
          continue
        }
        link.operationId = resolvedId
      } else if (config.operationId) {
        link.operationId = config.operationId
      } else if (config.operationRef) {
        link.operationRef = config.operationRef
      }

      if (config.parameters) {
        link.parameters = config.parameters
      }
      if (config.requestBody) {
        link.requestBody = config.requestBody
      }
      if (config.description) {
        link.description = config.description
      }
      if (config.server) {
        link.server = config.server
      }

      if (!endpointSpec.responses) {
        endpointSpec.responses = {}
      }
      if (!endpointSpec.responses[statusCode]) {
        endpointSpec.responses[statusCode] = {
          description: defaultStatusDescription(Number(statusCode)),
          content: {},
        }
      }
      const responseEntry = endpointSpec.responses[statusCode]
      if (!responseEntry.links) {
        responseEntry.links = {}
      }
      responseEntry.links[config.name] = link
    }
  }

  // Populate top-level tags: merge manual tags from options with auto-collected from endpoints
  const manualTags = new Map((options?.tags || []).map((t) => [t.name, t]))
  const discoveredNames = new Set<string>()
  for (const methods of Object.values(swaggerSpec.paths)) {
    for (const endpoint of Object.values(methods)) {
      for (const tag of endpoint.tags) {
        discoveredNames.add(tag)
      }
    }
  }
  // Manual tags first (preserves user ordering), then auto-discovered ones
  for (const tag of manualTags.values()) {
    swaggerSpec.tags.push(tag)
  }
  for (const name of discoveredNames) {
    if (!manualTags.has(name)) {
      swaggerSpec.tags.push({ name })
    }
  }

  // Detach from the global registry so subsequent calls don't overwrite this spec's schemas
  const ownedSchemas: Record<string, TSwaggerSchema> = {}
  for (const [key, value] of Object.entries(globalSchemas)) {
    ownedSchemas[key] = cloneSchema(value)
  }
  swaggerSpec.components.schemas = ownedSchemas

  if (Object.keys(collectedSecuritySchemes).length > 0) {
    swaggerSpec.components.securitySchemes = collectedSecuritySchemes
  }

  convertSpecSchemas(swaggerSpec, is31 ? convertSchemaTo31 : convertSchemaTo30)

  return swaggerSpec
}

function resolveSwaggerSchemaFromConfig(type?: TSwaggerConfigType) {
  if (type === undefined) {
    return undefined
  }
  const ensured = ensureSchema(type)
  return toSchemaOrRef(ensured)
}

function resolveResponseHeaders(
  headers: Record<string, TSwaggerResponseHeader>,
):
  | Record<
      string,
      { description?: string; required?: boolean; schema: TSwaggerSchema; example?: unknown }
    >
  | undefined {
  const resolved: Record<
    string,
    { description?: string; required?: boolean; schema: TSwaggerSchema; example?: unknown }
  > = {}
  let hasAny = false
  for (const [name, header] of Object.entries(headers)) {
    const schema = resolveSwaggerSchemaFromConfig(header.type) || { type: 'string' }
    const entry: {
      description?: string
      required?: boolean
      schema: TSwaggerSchema
      example?: unknown
    } = { schema }
    if (header.description) {
      entry.description = header.description
    }
    if (header.required !== undefined) {
      entry.required = header.required
    }
    if (header.example !== undefined) {
      entry.example = header.example
    }
    resolved[name] = entry
    hasAny = true
  }
  return hasAny ? resolved : undefined
}

function toSchemaOrRef(result?: SchemaEnsureResult): TSwaggerSchema | undefined {
  if (!result) {
    return undefined
  }
  if (result.ref) {
    return { $ref: result.ref }
  }
  return cloneSchema(result.schema)
}

/** The request body of a parameter that reads an upload; a content type set by decorator wins. */
function uploadContent(
  source: string | undefined,
  name: string | undefined,
): Record<string, TSwaggerSchema> | undefined {
  const file = (): TSwaggerSchema => ({ type: 'string', format: 'binary' })
  if (source === 'BODY_STREAM') {
    return { 'application/octet-stream': file() }
  }
  if (source === 'FORM_PARTS') {
    return { 'multipart/form-data': { type: 'object' } }
  }
  if (source === 'FILE') {
    const field = name || 'file'
    return {
      'multipart/form-data': {
        type: 'object',
        properties: { [field]: file() },
        required: [field],
      },
      'application/octet-stream': file(),
    }
  }
  return undefined
}

function inferBodyContentType(schema: TSwaggerSchema, resolved?: TSwaggerSchema) {
  const target = resolved ?? resolveSchemaFromRef(schema)
  const schemaType = target?.type ?? schema.type
  if (
    typeof schemaType === 'string' &&
    ['string', 'number', 'integer', 'boolean'].includes(schemaType)
  ) {
    return 'text/plain'
  }
  return 'application/json'
}

const SIMPLE_QUERY_TYPES = new Set(['string', 'number', 'integer', 'boolean'])

/** The schema of a query parameter, `undefined` when it is not a simple one. */
function normalizeQueryParamSchema(schema: TSwaggerSchema) {
  const target = resolveSchemaFromRef(schema) || schema
  const value = withoutNull(target)
  const simple = value.type === 'array' ? isArrayOfSimpleItems(value.items) : isSimpleSchema(value)
  if (!simple) {
    return undefined
  }
  return value === target ? schema : value
}

/** The schema less its `null` part, which a query parameter cannot be; itself without one. */
function withoutNull(schema: TSwaggerSchema): TSwaggerSchema {
  const members = (schema.anyOf ?? schema.oneOf)?.filter((member) => member.type !== 'null')
  if (members?.length === 1) {
    const own = { ...schema }
    delete own.anyOf
    delete own.oneOf
    delete own.nullable
    const [only] = members
    return { ...withoutNull(resolveSchemaFromRef(only) ?? only), ...own }
  }
  if (!schema.nullable && !Array.isArray(schema.type) && !schema.enum?.includes(null)) {
    return schema
  }
  const value = { ...schema }
  delete value.nullable
  if (Array.isArray(value.type)) {
    const types = value.type.filter((type) => type !== 'null')
    value.type = types.length === 1 ? types[0] : types
  }
  if (value.enum) {
    value.enum = value.enum.filter((item) => item !== null)
  }
  return value
}

function isArrayOfSimpleItems(items: TSwaggerSchema | TSwaggerSchema[] | undefined) {
  if (!items) {
    return false
  }
  if (Array.isArray(items)) {
    if (items.length === 0) {
      return false
    }
    return items.every((entry) => isSimpleSchema(entry))
  }
  return isSimpleSchema(items)
}

function isSimpleSchema(schema: TSwaggerSchema | undefined, seen = new Set<TSwaggerSchema>()) {
  if (!schema) {
    return false
  }
  if (seen.has(schema)) {
    return false
  }
  seen.add(schema)
  if (schema.$ref) {
    const resolved = resolveSchemaFromRef(schema)
    if (!resolved) {
      return false
    }
    return isSimpleSchema(resolved, seen)
  }
  if (typeof schema.type === 'string' && SIMPLE_QUERY_TYPES.has(schema.type)) {
    return true
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return true
  }
  if (schema.const !== undefined) {
    return true
  }
  return false
}

function resetSchemaRegistry() {
  schemaRefs = new WeakMap<object, string>()
  nameToType.clear()
  nameToIdentity.clear()
  for (const key of Object.keys(globalSchemas)) {
    delete globalSchemas[key]
  }
}

function ensureSchema(type: unknown): SchemaEnsureResult | undefined {
  if (type === undefined || type === null) {
    return undefined
  }

  const resolution = createSchemaResolution(type)
  if (!resolution) {
    return undefined
  }

  if (resolution.kind === 'inline') {
    return {
      schema: cloneSchema(resolution.schema),
      isComponent: false,
    }
  }

  const schemaClone = cloneSchema(resolution.schema)
  const componentName = ensureComponentName(
    resolution.typeRef,
    schemaClone,
    resolution.suggestedName,
  )

  return {
    schema: cloneSchema(globalSchemas[componentName]),
    ref: `#/components/schemas/${componentName}`,
    componentName,
    isComponent: true,
  }
}

function createSchemaResolution(type: unknown): SchemaResolution | undefined {
  if (type === undefined || type === null) {
    return undefined
  }

  if (isSwaggerSchema(type)) {
    return { kind: 'inline', schema: cloneSchema(type) }
  }

  if (Array.isArray(type)) {
    if (type.length === 1) {
      const itemEnsured = ensureSchema(type[0])
      const itemsSchema = toSchemaOrRef(itemEnsured)
      return {
        kind: 'inline',
        schema: {
          type: 'array',
          items: itemsSchema,
        },
      }
    }
    return { kind: 'inline', schema: { type: 'array' } }
  }

  if (isLiteralValue(type)) {
    return { kind: 'inline', schema: schemaFromLiteral(type) }
  }

  if (isPrimitiveConstructor(type)) {
    return { kind: 'inline', schema: schemaFromPrimitiveCtor(type as Function) }
  }

  if (typeof type === 'function') {
    const resolution = schemaFromFunction(type)
    if (resolution) {
      return resolution
    }
  }

  if (typeof type === 'object') {
    const resolution = schemaFromInstance(type as object)
    if (resolution) {
      return resolution
    }
  }

  return undefined
}

function schemaFromFunction(fn: Function): SchemaResolution | undefined {
  const ctor = fn as Function & { toJsonSchema?: () => unknown }
  if (typeof ctor.toJsonSchema === 'function') {
    // undefined when an atscript annotated type's toJsonSchema() threw (schema emit disabled)
    return componentFromToJsonSchema(ctor as { toJsonSchema: () => unknown }, ctor.name)
  }

  if (fn.length === 0) {
    try {
      const result = (fn as () => unknown)()
      if (result && result !== fn) {
        return createSchemaResolution(result)
      }
    } catch {
      // ignore runtime errors from invoking factories
    }
  }

  return undefined
}

function schemaFromInstance(obj: object): SchemaResolution | undefined {
  if (isSwaggerSchema(obj)) {
    return { kind: 'inline', schema: cloneSchema(obj as TSwaggerSchema) }
  }

  const ctor = (obj as { constructor?: { toJsonSchema?: () => unknown; name?: string } })
    .constructor
  if (ctor && typeof ctor.toJsonSchema === 'function') {
    return componentFromToJsonSchema(ctor as { toJsonSchema: () => unknown }, ctor.name)
  }

  if (typeof (obj as { toJsonSchema?: () => unknown }).toJsonSchema === 'function') {
    return componentFromToJsonSchema(obj as { toJsonSchema: () => unknown }, getTypeName(obj))
  }

  return undefined
}

/**
 * Resolves a `toJsonSchema()` host to a named component resolution, or
 * `undefined` when an atscript annotated type's schema emit is disabled
 * (see {@link callToJsonSchema}).
 */
function componentFromToJsonSchema(
  host: { toJsonSchema: () => unknown },
  suggestedName?: string,
): SchemaResolution | undefined {
  const schema = callToJsonSchema(host)
  return schema ? { kind: 'component', schema, typeRef: host, suggestedName } : undefined
}

/**
 * Structural (duck-typed) guard for atscript annotated types.
 *
 * Mirrors the `isAnnotatedType` contract from
 * `atscript/packages/typescript/src/runtime/annotated-type.ts`: an annotated
 * type carries a truthy `__is_atscript_annotated_type` marker, and codegen
 * always renders a `static toJsonSchema()` alongside it.
 *
 * NOTE: this must stay a structural check — `@moostjs/swagger` cannot import
 * any `@atscript/*` package because atscript depends on moost (the import
 * would be circular).
 */
function isAtscriptAnnotatedType(type: unknown): type is { toJsonSchema: () => unknown } {
  if (!type || (typeof type !== 'function' && typeof type !== 'object')) {
    return false
  }
  const candidate = type as {
    __is_atscript_annotated_type?: unknown
    toJsonSchema?: unknown
  }
  return !!candidate.__is_atscript_annotated_type && typeof candidate.toJsonSchema === 'function'
}

let atscriptJsonSchemaHintLogged = false

/**
 * Calls `toJsonSchema()` guarding the atscript case: when the atscript project
 * does not enable `emit.jsonSchema` (`jsonSchema: false`, the default of the
 * `@atscript/typescript` plugin — see its `plugin.ts` options doc), the
 * generated `toJsonSchema()` is a stub that throws at runtime. In that case a
 * one-time hint is logged and `undefined` is returned so callers fall back to
 * the generic (pre-atscript) resolution. Non-annotated types keep the previous
 * behavior: errors propagate as before.
 */
function callToJsonSchema(host: { toJsonSchema: () => unknown }): TSwaggerSchema | undefined {
  try {
    return asSwaggerSchema(host.toJsonSchema())
  } catch (error) {
    if (!isAtscriptAnnotatedType(host)) {
      throw error
    }
    if (!atscriptJsonSchemaHintLogged) {
      atscriptJsonSchemaHintLogged = true
      // oxlint-disable-next-line no-console
      console.warn(
        '[moost-swagger] toJsonSchema() of an atscript annotated type threw; falling back to a generic schema. Enable jsonSchema emit in the @atscript/typescript plugin options (jsonSchema: "bundle" or "lazy") to get real schemas in the OpenAPI spec.',
      )
    }
    return undefined
  }
}

function asSwaggerSchema(schema: unknown): TSwaggerSchema {
  if (!schema || typeof schema !== 'object') {
    return {}
  }
  return cloneSchema(schema as TSwaggerSchema)
}

function ensureComponentName(typeRef: object, schema: TSwaggerSchema, suggestedName?: string) {
  const existing = schemaRefs.get(typeRef)
  if (existing) {
    if (!globalSchemas[existing]) {
      globalSchemas[existing] = cloneSchema(schema)
    }
    return existing
  }

  const baseName = sanitizeComponentName(
    suggestedName || schema.title || getTypeName(typeRef) || 'Schema',
  )
  const { $defs, ...body } = schema
  const identity = schemaIdentity(body, $defs)
  const candidate = freeComponentName(baseName, identity, (name) => nameToType.has(name))

  nameToType.set(candidate, typeRef)
  nameToIdentity.set(candidate, identity)
  schemaRefs.set(typeRef, candidate)
  applySwaggerMetadata(typeRef, schema)
  globalSchemas[candidate] = cloneSchema(schema)
  hoistDefs(globalSchemas[candidate])

  return candidate
}

/** `baseName`, suffixed until it is unused — or used for a schema of the same `identity`. */
function freeComponentName(
  baseName: string,
  identity: string,
  isTaken: (name: string) => boolean = () => false,
): string {
  let name = baseName
  for (let i = 1; isTaken(name) || (nameToIdentity.get(name) ?? identity) !== identity; i++) {
    name = `${baseName}_${i}`
  }
  return name
}

const DEFS_REF = '#/$defs/'
const COMPONENTS_REF = '#/components/schemas/'

/**
 * What `schema` describes, as a string: its content plus that of every `$defs` entry it reaches,
 * so two same-looking schemas whose `#/$defs/X` differ are told apart.
 */
function schemaIdentity(schema: TSwaggerSchema, defs: Record<string, TSwaggerSchema> = {}) {
  const reached = new Set<string>()
  const canonical = (node: unknown) =>
    JSON.stringify(node, (_key, value: unknown) => {
      if (typeof value === 'string' && value.startsWith(DEFS_REF)) {
        reached.add(value.slice(DEFS_REF.length))
      }
      return value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
        : value
    })
  let identity = canonical(schema)
  // the set grows while it is walked
  for (const name of reached) {
    identity += `\n${name}: ${canonical(defs[name])}`
  }
  return identity
}

/** The `$defs` in scope of a schema, and the component each of their refs is rewritten to. */
interface TDefsScope {
  defs: Record<string, TSwaggerSchema>
  refs: Record<string, string>
}

/**
 * When a schema has `$defs`, hoist each definition into `globalSchemas`
 * (i.e. `#/components/schemas/`) and rewrite all `#/$defs/X` references
 * throughout the schema tree to the component that holds it: `X`, or `X_1`, …
 * when another schema has that name. Removes the `$defs` property from the
 * schema after hoisting.
 */
function hoistDefs(schema: TSwaggerSchema, outer?: TDefsScope) {
  const own = schema.$defs ?? {}
  delete schema.$defs
  const scope: TDefsScope = { defs: { ...outer?.defs, ...own }, refs: { ...outer?.refs } }
  const added: string[] = []
  for (const [name, def] of Object.entries(own)) {
    const identity = schemaIdentity(def, scope.defs)
    const componentName = freeComponentName(name, identity)
    scope.refs[DEFS_REF + name] = COMPONENTS_REF + componentName
    if (!globalSchemas[componentName]) {
      nameToIdentity.set(componentName, identity)
      globalSchemas[componentName] = cloneSchema(def)
      added.push(componentName)
    }
  }
  // Only now every name is known: definitions may refer to each other, and hold `$defs` too
  for (const componentName of added) {
    hoistDefs(globalSchemas[componentName], scope)
  }
  rewriteDefsRefs(schema, scope.refs)
}

/** Recursively rewrite `#/$defs/X` (`$ref` and discriminator mapping) → its component ref. */
function rewriteDefsRefs(node: object, refs: Record<string, string>) {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string' && value.startsWith(DEFS_REF)) {
      ;(node as Record<string, string>)[key] =
        refs[value] ?? value.replace(DEFS_REF, COMPONENTS_REF)
    } else if (value && typeof value === 'object') {
      rewriteDefsRefs(value as object, refs)
    }
  }
}

function applySwaggerMetadata(typeRef: object, schema: TSwaggerSchema) {
  try {
    const mate = getSwaggerMate()
    const meta = mate.read(typeRef as never) as
      | (TSwaggerMate & { label?: string; id?: string; description?: string })
      | undefined
    if (meta) {
      if (meta.swaggerExample !== undefined && schema.example === undefined) {
        schema.example = meta.swaggerExample
      }
      const title = meta.label || meta.id
      if (title && !schema.title) {
        schema.title = title
      }
      if (meta.swaggerDescription && !schema.description) {
        schema.description = meta.swaggerDescription
      } else if (meta.description && !schema.description) {
        schema.description = meta.description
      }
    }
  } catch {
    // ignore metadata errors
  }
  if (schema.example === undefined) {
    const exampleFn = (typeRef as { toExampleData?: () => unknown }).toExampleData
    if (typeof exampleFn === 'function') {
      const example = exampleFn.call(typeRef)
      if (example !== undefined) {
        schema.example = example
      }
    }
  }
}

function sanitizeComponentName(name: string) {
  const sanitized = name.replaceAll(/[^A-Za-z0-9_.-]/g, '_')
  return sanitized || 'Schema'
}

function getTypeName(typeRef: object) {
  if (typeof typeRef === 'function' && typeRef.name) {
    return typeRef.name
  }
  const ctor = (typeRef as { constructor?: { name?: string } }).constructor
  if (ctor && ctor !== Object && ctor.name) {
    return ctor.name
  }
  return undefined
}

function isSwaggerSchema(candidate: unknown): candidate is TSwaggerSchema {
  if (!candidate || typeof candidate !== 'object') {
    return false
  }
  const obj = candidate as Record<string, unknown>
  return (
    '$ref' in obj ||
    'type' in obj ||
    'properties' in obj ||
    'items' in obj ||
    'allOf' in obj ||
    'anyOf' in obj ||
    'oneOf' in obj
  )
}

function isLiteralValue(value: unknown): value is string | number | boolean | bigint {
  const type = typeof value
  return type === 'string' || type === 'number' || type === 'boolean' || type === 'bigint'
}

function schemaFromLiteral(value: string | number | boolean | bigint): TSwaggerSchema {
  if (typeof value === 'string') {
    if (['string', 'number', 'boolean', 'integer', 'object', 'array'].includes(value)) {
      return { type: value }
    }
    return { const: value, type: 'string' }
  }
  if (typeof value === 'number') {
    return {
      const: value,
      type: Number.isInteger(value) ? 'integer' : 'number',
    }
  }
  if (typeof value === 'boolean') {
    return { const: value, type: 'boolean' }
  }
  return { const: value.toString(), type: 'integer' }
}

function isPrimitiveConstructor(value: unknown): value is Function {
  if (typeof value !== 'function') {
    return false
  }
  return (
    value === String ||
    value === Number ||
    value === Boolean ||
    value === BigInt ||
    value === Date ||
    value === Array ||
    value === Object ||
    value === Symbol
  )
}

function schemaFromPrimitiveCtor(fn: Function): TSwaggerSchema {
  switch (fn) {
    case String: {
      return { type: 'string' }
    }
    case Number: {
      return { type: 'number' }
    }
    case Boolean: {
      return { type: 'boolean' }
    }
    case BigInt: {
      return { type: 'integer' }
    }
    case Date: {
      return { type: 'string', format: 'date-time' }
    }
    case Array: {
      return { type: 'array' }
    }
    case Object: {
      return { type: 'object' }
    }
    case Symbol: {
      return { type: 'string' }
    }
    default: {
      return { type: 'object' }
    }
  }
}

function resolveSchemaFromRef(schema: TSwaggerSchema): TSwaggerSchema | undefined {
  if (!schema.$ref) {
    return schema
  }
  const refName = schema.$ref.replace('#/components/schemas/', '')
  return globalSchemas[refName]
}

function cloneSchema(schema: TSwaggerSchema): TSwaggerSchema {
  return JSON.parse(JSON.stringify(schema)) as TSwaggerSchema
}

/**
 * The status the runtime answers with when the handler sets none — wooks' own rule
 * (`getDefaultHttpStatus`): POST with a body → 201, any other method with a body → 200,
 * no body → 204.
 */
function getDefaultStatusCode(httpMethod: string, hasBody = true) {
  return getDefaultHttpStatus(httpMethod.toUpperCase(), hasBody)
}

/** The default success response a link attaches to: the one the endpoint documents (with or without a body). */
function defaultLinkStatus(endpointSpec: TEndpointSpec, httpMethod: string) {
  const withBody = getDefaultStatusCode(httpMethod, true)
  const noBody = getDefaultStatusCode(httpMethod, false)
  return !endpointSpec.responses?.[withBody] && endpointSpec.responses?.[noBody] ? noBody : withBody
}

const STATUS_DESCRIPTIONS: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
  301: 'Moved Permanently',
  302: 'Found',
  304: 'Not Modified',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  410: 'Gone',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
}

function defaultStatusDescription(code: number): string {
  return STATUS_DESCRIPTIONS[code] || 'Response'
}

// --- OpenAPI version of the schemas ---

type TSchemaContent = Record<string, { schema: TSwaggerSchema }>

/** Runs `convert` on every schema of the document, nested ones included (parents first). */
function convertSpecSchemas(
  spec: {
    paths: Record<string, Record<string, TEndpointSpec>>
    components: { schemas: Record<string, TSwaggerSchema> }
  },
  convert: (schema: TSwaggerSchema) => void,
) {
  const visit = (schema: TSwaggerSchema) => {
    convert(schema)
    const { items, not, additionalProperties } = schema
    const nested = [
      ...Object.values(schema.properties ?? {}),
      ...(Array.isArray(items) ? items : [items]),
      ...(schema.allOf ?? []),
      ...(schema.anyOf ?? []),
      ...(schema.oneOf ?? []),
      not,
      additionalProperties,
    ]
    for (const sub of nested) {
      if (sub && typeof sub === 'object') {
        visit(sub)
      }
    }
  }
  const visitContent = (content: TSchemaContent = {}) => {
    for (const { schema } of Object.values(content)) {
      visit(schema)
    }
  }

  for (const schema of Object.values(spec.components.schemas)) {
    visit(schema)
  }
  for (const endpoint of Object.values(spec.paths).flatMap((methods) => Object.values(methods))) {
    for (const { schema } of endpoint.parameters) {
      visit(schema)
    }
    for (const { content, headers } of Object.values(endpoint.responses ?? {})) {
      visitContent(content)
      visitContent(headers)
    }
    visitContent(endpoint.requestBody?.content)
    for (const callback of Object.values(endpoint.callbacks ?? {})) {
      for (const operation of Object.values(callback).flatMap((item) => Object.values(item))) {
        visitContent(
          (operation as { requestBody?: { content: TSchemaContent } }).requestBody?.content,
        )
      }
    }
  }
}

/**
 * 3.0 has no `null` type, no list of types and no `const`, and an array must say what its items
 * are.
 */
function convertSchemaTo30(schema: TSwaggerSchema) {
  if (schema.const !== undefined) {
    schema.enum = [schema.const as string]
    if (schema.const === null) {
      schema.nullable = true
    }
    delete schema.const
  }

  for (const union of ['anyOf', 'oneOf'] as const) {
    const members = schema[union]
    const rest = members?.filter((member) => member.type !== 'null')
    if (!rest || rest.length === members!.length) {
      continue
    }
    schema.nullable = true
    if (rest.length !== 1) {
      schema[union] = rest
      continue
    }
    delete schema[union]
    const [only] = rest
    if (only.$ref || Object.keys(only).some((key) => key !== 'nullable' && key in schema)) {
      schema.allOf = [...(schema.allOf ?? []), only] // nothing may stand beside a `$ref`
    } else {
      Object.assign(schema, only, { nullable: true })
    }
  }

  if (schema.type === 'null' || Array.isArray(schema.type)) {
    const listed = [schema.type].flat()
    const types = listed.filter((type) => type !== 'null')
    delete schema.type
    if (types.length < listed.length) {
      schema.nullable = true
    }
    if (types.length === 0) {
      schema.enum = [null]
    } else if (types.length === 1) {
      schema.type = types[0]
    } else {
      const anyType: TSwaggerSchema = { anyOf: types.map((type) => ({ type })) }
      Object.assign(schema, schema.anyOf ? { allOf: [...(schema.allOf ?? []), anyType] } : anyType)
    }
  }

  if (schema.type === 'array' && !schema.items) {
    schema.items = {}
  }
}

/** 3.1 has no `nullable`: `null` is a type. */
function convertSchemaTo31(schema: TSwaggerSchema) {
  if (!schema.nullable) {
    return
  }
  delete schema.nullable
  if (typeof schema.type === 'string') {
    schema.type = [schema.type, 'null']
  } else if (Array.isArray(schema.type)) {
    if (!schema.type.includes('null')) {
      schema.type.push('null')
    }
  } else if (Object.keys(schema).length > 0) {
    // `$ref`, `anyOf`, …: a `type` beside them would narrow them to `null`
    const inner = { ...schema }
    for (const key of Object.keys(schema)) {
      delete schema[key as keyof TSwaggerSchema]
    }
    schema.anyOf = [inner, { type: 'null' }]
  }
}

// --- Security scheme helpers ---

interface TAuthTransportDeclaration {
  bearer?: { format?: string; description?: string }
  basic?: { description?: string }
  apiKey?: { name: string; in: 'header' | 'query' | 'cookie'; description?: string }
  cookie?: { name: string; description?: string }
}

/**
 * Names the scheme in `schemes`: `baseName`, suffixed when it already stands for another
 * credential (e.g. a different header). For the same credential the existing definition wins —
 * a manual one from the options may say more.
 */
function registerScheme(
  baseName: string,
  scheme: TSwaggerSecurityScheme,
  schemes: Record<string, TSwaggerSecurityScheme>,
): string {
  const credential = (s: TSwaggerSecurityScheme) =>
    s.type === 'http'
      ? `http ${s.scheme.toLowerCase()}`
      : s.type === 'apiKey'
        ? `${s.in} ${s.in === 'header' ? s.name.toLowerCase() : s.name}`
        : s.type
  let name = baseName
  for (let i = 1; schemes[name] && credential(schemes[name]) !== credential(scheme); i++) {
    name = `${baseName}_${i}`
  }
  schemes[name] = { ...scheme, ...schemes[name] }
  return name
}

/** Registers the schemes of one guard's transports; returns the requirements they stand for (OR). */
function transportsToSecurityRequirement(
  transports: TAuthTransportDeclaration,
  schemes: Record<string, TSwaggerSecurityScheme>,
): TSwaggerSecurityRequirement[] {
  const { bearer, basic, apiKey, cookie } = transports
  const requirements: TSwaggerSecurityRequirement[] = []
  const add = (baseName: string, scheme: TSwaggerSecurityScheme, description?: string) => {
    const described = description ? { ...scheme, description } : scheme
    requirements.push({ [registerScheme(baseName, described, schemes)]: [] })
  }
  if (bearer) {
    const format = bearer.format ? { bearerFormat: bearer.format } : {}
    add('bearerAuth', { type: 'http', scheme: 'bearer', ...format }, bearer.description)
  }
  if (basic) {
    add('basicAuth', { type: 'http', scheme: 'basic' }, basic.description)
  }
  if (apiKey) {
    add('apiKeyAuth', { type: 'apiKey', name: apiKey.name, in: apiKey.in }, apiKey.description)
  }
  if (cookie) {
    add('cookieAuth', { type: 'apiKey', name: cookie.name, in: 'cookie' }, cookie.description)
  }
  return requirements
}

type TMetaWithSecurity = TSwaggerMate & {
  authTransports?: TAuthTransportDeclaration | TAuthTransportDeclaration[]
}

/**
 * Collects schemes and builds the security requirement for one or more
 * `@Authenticate` guards. Multiple stacked guards are AND-combined
 * (merged into a single requirement object via cross-product), while
 * multiple transports within a single guard remain OR-alternatives.
 */
function applyAuthTransports(
  transports: TAuthTransportDeclaration | TAuthTransportDeclaration[],
  schemes: Record<string, TSwaggerSecurityScheme>,
): TSwaggerSecurityRequirement[] {
  const list = Array.isArray(transports) ? transports : [transports]
  let combined: TSwaggerSecurityRequirement[] = [{}]
  for (const entry of list) {
    const requirements = transportsToSecurityRequirement(entry, schemes)
    if (requirements.length === 0) {
      continue
    }
    const next: TSwaggerSecurityRequirement[] = []
    for (const base of combined) {
      for (const requirement of requirements) {
        next.push({ ...base, ...requirement })
      }
    }
    combined = next
  }
  return combined.filter((requirement) => Object.keys(requirement).length > 0)
}

function resolveOperationSecurity(
  cmeta: TMetaWithSecurity | undefined,
  hmeta: TMetaWithSecurity | undefined,
  schemes: Record<string, TSwaggerSecurityScheme>,
): TSwaggerSecurityRequirement[] | undefined {
  // Handler-level swagger overrides first
  if (hmeta?.swaggerPublic) {
    return []
  }
  if (hmeta?.swaggerSecurity?.length) {
    return hmeta.swaggerSecurity
  }
  if (hmeta?.authTransports) {
    // the controller's guards run too, unless a @Swagger* decorator states its security
    const stated = cmeta?.swaggerPublic || cmeta?.swaggerSecurity?.length
    const inherited = (!stated && cmeta?.authTransports) || []
    return applyAuthTransports([inherited, hmeta.authTransports].flat(), schemes)
  }

  // Controller-level
  if (cmeta?.swaggerPublic) {
    return []
  }
  if (cmeta?.swaggerSecurity?.length) {
    return cmeta.swaggerSecurity
  }
  if (cmeta?.authTransports) {
    return applyAuthTransports(cmeta.authTransports, schemes)
  }

  return undefined
}
