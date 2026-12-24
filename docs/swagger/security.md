# Security

Swagger reads your `@Authenticate()` guards. Routes with a guard get a lock in the page, and the button "Authorize" asks for the right kind of login.

```ts
// src/orders.controller.ts
import { Authenticate, defineAuthGuard, Get, HttpError } from '@moostjs/event-http'
import { SwaggerPublic } from '@moostjs/swagger'
import { Controller, Param } from 'moost'

const tokenGuard = defineAuthGuard({ bearer: { format: 'JWT' } }, ({ bearer }) => {
  if (bearer !== process.env.API_TOKEN) throw new HttpError(401, 'Invalid token')
})

@Controller('orders')
@Authenticate(tokenGuard)
export class OrdersController {
  @Get(':id')
  find(@Param('id') id: number) {
    return { id }
  }
}

@Controller('status')
export class StatusController {
  @SwaggerPublic()
  @Get('')
  status() {
    return 'ok'
  }
}
```

In the document (other fields left out):

```json
{
  "paths": {
    "/orders/{id}": { "get": { "security": [{ "bearerAuth": [] }] } },
    "/status": { "get": { "security": [] } }
  },
  "components": {
    "securitySchemes": {
      "bearerAuth": { "type": "http", "scheme": "bearer", "bearerFormat": "JWT" }
    }
  }
}
```

How to write guards is explained in [Authentication](/webapp/auth).

::: warning These decorators only describe
`@SwaggerPublic()`, `@SwaggerSecurity()` and `@SwaggerSecurityAll()` change the document, not the access. Only `@Authenticate()` protects a route, and `@SwaggerPublic()` does not open it.
:::

## Kinds of login

| Guard | In the document | Name |
|---|---|---|
| `{ bearer: { format: 'JWT' } }` | HTTP login with a bearer token | `bearerAuth` |
| `{ basic: {} }` | HTTP login with name and password | `basicAuth` |
| `{ apiKey: { name: 'X-Api-Key', in: 'header' } }` | API key in a header, query parameter or cookie | `apiKeyAuth` |
| `{ cookie: { name: 'session' } }` | API key in a cookie | `cookieAuth` |

- Each may have a `description`, which the page shows.
- Guards that read different keys, such as two headers, get a name each: `apiKeyAuth`, `apiKeyAuth_1`.

## Several logins

**One of them is enough:** list them in one guard. The document shows alternatives.

```ts
import { Authenticate, defineAuthGuard, Get } from '@moostjs/event-http'
import { Controller } from 'moost'
import { checkKey, checkToken } from './checks'

const tokenOrKey = defineAuthGuard(
  { bearer: { format: 'JWT' }, apiKey: { name: 'X-Api-Key', in: 'header' } },
  ({ bearer, apiKey }) => {
    if (bearer) checkToken(bearer)
    else if (apiKey) checkKey(apiKey)
  },
)

@Controller('reports')
export class ReportsController {
  @Authenticate(tokenOrKey)
  @Get('')
  list() {
    return []
  }
}
```

**All of them are needed:** put several `@Authenticate()` on the method, or one on the controller and one on the method. [All guards run](/webapp/auth#several-guards-on-one-route), and the document asks for all logins together.

## Say it yourself {#global-security}

Swagger knows nothing about a login that is checked elsewhere, for example by OAuth 2 in a gateway. Describe it in the options, and name it on the routes:

```ts
// src/swagger.ts
import { SwaggerController } from '@moostjs/swagger'

export const swagger = new SwaggerController({
  title: 'Orders API',
  securitySchemes: {
    oauth2: {
      type: 'oauth2',
      flows: {
        authorizationCode: {
          authorizationUrl: 'https://auth.example.com/authorize',
          tokenUrl: 'https://auth.example.com/token',
          scopes: { 'orders:read': 'Read orders', 'orders:write': 'Change orders' },
        },
      },
    },
  },
  security: [{ oauth2: ['orders:read'] }], // for all routes that say nothing else
})
```

```ts
import { Post } from '@moostjs/event-http'
import { SwaggerSecurity, SwaggerSecurityAll } from '@moostjs/swagger'
import { Controller } from 'moost'

@Controller('orders')
export class OrderActionsController {
  @SwaggerSecurity('oauth2', ['orders:write'])
  @Post('sync')
  sync() {
    return 'started'
  }

  // both together
  @SwaggerSecurityAll({ oauth2: ['orders:write'], apiKeyAuth: [] })
  @Post('reset')
  reset() {
    return 'started'
  }
}
```

- Several `@SwaggerSecurity()` on one route are alternatives: one of them is enough.
- The possible values of `type` are `http`, `apiKey`, `oauth2` and `openIdConnect`.
- Your schemes and the found ones are both in the document. If you describe `bearerAuth` yourself, your fields, such as `description`, are kept.
- How to hand the options to the app: [Title, version and other options](/swagger/serving-ui#title-version-and-other-options).

## Which one counts

The first that exists is used for a route:

1. on the method: `@SwaggerPublic()`, then `@SwaggerSecurity()` or `@SwaggerSecurityAll()`
2. on the method: `@Authenticate()`, together with those of the controller
3. on the controller: the same decorators, in the same order
4. the option `security`

If the controller describes its login with one of the `@Swagger…` decorators, a method with a guard of its own shows only that guard. Name both there with `@SwaggerSecurityAll()`.

Guards that you add with `applyGlobalInterceptors()` are not seen. Use the option `security` for them.

## Next steps

- [Authentication](/webapp/auth) and [Guards](/webapp/guards)
- [Protect the page itself](/swagger/serving-ui#protect-the-page)
