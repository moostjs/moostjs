# Swagger Reference

All options, decorators and exports of `@moostjs/swagger`.

## Options

`new SwaggerController(options)` and [`mapToSwaggerSpec(overview, options)`](/swagger/export) take the same object. All fields are optional. Its type is `TSwaggerOptions`. How to use it in an app: [Title, version and other options](/swagger/serving-ui#title-version-and-other-options).

### Document

| Option | Default | Meaning |
|---|---|---|
| `title` | `'API Documentation'` | name of the API. Without any options object, `SwaggerController` uses `'Moost API'` |
| `version` | `'1.0.0'` | version of your API |
| `description` | | longer text, Markdown works |
| `contact` | | `{ name?, url?, email? }` |
| `license` | | `{ name, url? }` |
| `termsOfService` | | address of the terms |
| `servers` | | list of `{ url, description? }`, offered in the page as a choice |
| `tags` | | list of `{ name, description?, externalDocs? }`: order and texts of the [groups](/swagger/operations#groups) |
| `externalDocs` | | `{ url, description? }`: a link at the top of the page |
| `openapiVersion` | `'3.0'` | `'3.0'` or `'3.1'`, [see below](#openapi-version) |
| `securitySchemes` | | [logins](/swagger/security#global-security) by name |
| `security` | | logins for all routes that say nothing else |

### Serving

| Option | Default | Meaning |
|---|---|---|
| `cors` | off | `true` lets every website read the document, a text only this one |

### Full example

```ts
// src/swagger.ts
import { SwaggerController } from '@moostjs/swagger'

export const swagger = new SwaggerController({
  title: 'Orders API',
  version: '2.1.0',
  description: 'Everything about orders.',
  contact: { name: 'API team', email: 'api@example.com' },
  license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
  termsOfService: 'https://example.com/terms',
  servers: [
    { url: 'https://api.example.com', description: 'Production' },
    { url: 'http://localhost:3000', description: 'On my computer' },
  ],
  tags: [{ name: 'Orders', description: 'Create and find orders' }],
  externalDocs: { url: 'https://example.com/guide', description: 'How to start' },
  openapiVersion: '3.1',
  cors: 'https://docs.example.com',
})
```

## OpenAPI version

Take `'3.0'` if a tool that reads the document does not know 3.1 yet. The same types work for both, and Swagger writes what the version allows:

| | 3.0 | 3.1 |
|---|---|---|
| `openapi` | `3.0.0` | `3.1.0` |
| a value that may be `null` | `nullable: true` | `type: ['string', 'null']` |
| one fixed value | `enum` with one value | `const` |

## Decorators

| Decorator | On | Guide |
|---|---|---|
| `@SwaggerTag(name)` | class, method | [Routes](/swagger/operations) |
| `@SwaggerDescription(text)` | method, type | [Routes](/swagger/operations) |
| `@SwaggerDeprecated()` | class, method | [Routes](/swagger/operations) |
| `@SwaggerExclude()` | class, method | [Routes](/swagger/operations) |
| `@SwaggerOperationId(id)` | method | [Operation ids](/swagger/operations#operation-ids) |
| `@SwaggerExternalDocs(url, text?)` | method | [Routes](/swagger/operations) |
| `@SwaggerParam({ name, in, description?, required?, type? })` | class, method | [Parameters](/swagger/parameters#describe-a-parameter-yourself) |
| `@SwaggerRequestBody(type)`, `@SwaggerRequestBody({ response, contentType? })` | method | [Request body](/swagger/request-body#describe-the-body-yourself) |
| `@SwaggerResponse(type, example?)`, `@SwaggerResponse(status, type, example?)` | method | [Responses](/swagger/responses) |
| `@SwaggerExample(value)` | type | [Examples](/swagger/schemas#examples-for-a-type) |
| `@SwaggerPublic()` | class, method | [Security](/swagger/security) |
| `@SwaggerSecurity(name, scopes?)` | class, method | [Security](/swagger/security#global-security) |
| `@SwaggerSecurityAll({ name: scopes })` | class, method | [Security](/swagger/security#global-security) |
| `@SwaggerLink(status?, name, options)` | method | [Links](/swagger/links-callbacks#links) |
| `@SwaggerCallback(name, options)` | method | [Callbacks](/swagger/links-callbacks#callbacks) |

From `moost`, Swagger also reads `@Label()`, `@Description()`, `@Id()` and `@Optional()`. From `@moostjs/event-http` it reads the routes, `@Query()`, `@Body()`, the upload decorators and `@Authenticate()`. `@Required()` has no effect here.

## Other exports

| Export | Use |
|---|---|
| `SwaggerController` | [the page and the document](/swagger/serving-ui) |
| `mapToSwaggerSpec(overview, options?)` | [the document as an object](/swagger/export) |
| `getSwaggerMate()` | [your own decorators](/swagger/operations#your-own-decorators) |

Types for your own code: `TSwaggerOptions`, `TSwaggerConfigType` (what counts as [a type or schema](/swagger/schemas#all-accepted-types)), `TSwaggerResponseOpts`, `TSwaggerResponseHeader`, `TSwaggerSecurityScheme`, `TSwaggerSecurityRequirement`, `TSwaggerLinkOptions`, `TSwaggerCallbackOptions`, `TSwaggerMate`.
