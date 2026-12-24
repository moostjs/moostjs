# Serve and Protect the Page

`SwaggerController` serves the page and the document. This page shows how to change its title and address, and who may open it.

| Address | What it is |
|---|---|
| `/api-docs` | the page (it redirects to `/api-docs/`) |
| `/api-docs/spec.json` | the document as JSON |
| `/api-docs/spec.yaml` | the document as YAML |

The scripts and styles of the page come from your server too, not from the internet. The page works in the Vite dev server and in the built app.

The document is made at the first request and then kept. Controllers that you register later do not appear.

## Title, version and other options

Create the object yourself, and tell Moost to use it instead of making its own:

```ts
// src/main.ts
import { MoostHttp } from '@moostjs/event-http'
import { SwaggerController } from '@moostjs/swagger'
import { createProvideRegistry, Moost } from 'moost'
import { OrdersController } from './controllers/orders.controller'

const swagger = new SwaggerController({
  title: 'Orders API',
  version: '2.1.0',
  description: 'Everything about orders.',
  servers: [{ url: 'https://api.example.com', description: 'Production' }],
})

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.setProvideRegistry(createProvideRegistry([SwaggerController, () => swagger]))
app.registerControllers(SwaggerController, OrdersController)
await app.init()
await http.listen(3000)
```

All options are in the [reference](/swagger/configuration). `createProvideRegistry()` is explained in [Provide and replace](/moost/di/provide-inject).

## Another address

```ts
app.registerControllers(['docs/api', SwaggerController])
```

The page is now at `/docs/api`, the document at `/docs/api/spec.json`.

## Protect the page

The page shows all routes to everybody who can reach the server. A guard for the [whole app](/webapp/guards#protect-the-whole-app-with-public-routes) protects it too. Otherwise you have two ways.

**Leave it out in production:**

```ts
if (process.env.NODE_ENV !== 'production') {
  app.registerControllers(SwaggerController)
}
```

**Ask for a password.** Make a subclass, and put a guard on it:

```ts
// src/protected-docs.controller.ts
import { HttpError } from '@moostjs/event-http'
import { SwaggerController } from '@moostjs/swagger'
import { useAuthorization, useResponse } from '@wooksjs/event-http'
import { Controller, defineBeforeInterceptor, Inherit, Intercept, TInterceptorPriority } from 'moost'

const askPassword = defineBeforeInterceptor(() => {
  const password = process.env.DOCS_PASSWORD
  if (!password || useAuthorization().basicCredentials()?.password !== password) {
    useResponse().setHeader('www-authenticate', 'Basic realm="API docs"')
    throw new HttpError(401, 'Password needed')
  }
}, TInterceptorPriority.GUARD)

@Inherit()
@Intercept(askPassword)
@Controller('api-docs')
export class ProtectedDocsController extends SwaggerController {}
```

Register `ProtectedDocsController` instead of `SwaggerController`. The header makes the browser show its login window. `@Inherit()` is needed: without it, the subclass has no routes.

## Several pages

One subclass for each page, each with its own options. The example serves the same API in two versions of OpenAPI:

```ts
// src/main.ts
import { MoostHttp } from '@moostjs/event-http'
import { SwaggerController } from '@moostjs/swagger'
import { createProvideRegistry, Inherit, Moost } from 'moost'
import { OrdersController } from './controllers/orders.controller'

@Inherit()
class Docs30 extends SwaggerController {}

@Inherit()
class Docs31 extends SwaggerController {}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.setProvideRegistry(
  createProvideRegistry(
    [Docs30, () => new Docs30({ title: 'Orders API', openapiVersion: '3.0' })],
    [Docs31, () => new Docs31({ title: 'Orders API', openapiVersion: '3.1' })],
  ),
)
app.registerControllers(['docs/v3.0', Docs30], ['docs/v3.1', Docs31], OrdersController)
await app.init()
await http.listen(3000)
```

Every page shows **all** controllers of the app. An own list for each page is not possible.

## Read the document from another website

A page on another domain may read the document only if you allow it. The option `cors: true` allows all websites, `cors: 'https://docs.example.com'` allows one. It is only for the addresses of Swagger. For your own routes, see [CORS](/webapp/headers).

## Next steps

- [Export the document](/swagger/export): write it to a file
- [Reference](/swagger/configuration): all options
