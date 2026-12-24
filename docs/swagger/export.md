# Export the Document

Some tools need the document as a file: generators for client code, checks in CI, API portals. You can get it without opening a port.

## Write it to a file

Add a second way to start your app, which writes the document instead of starting the server:

```ts
// src/main.ts
import { writeFileSync } from 'node:fs'
import { MoostHttp } from '@moostjs/event-http'
import { mapToSwaggerSpec } from '@moostjs/swagger'
import { Moost } from 'moost'
import { OrdersController } from './controllers/orders.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(OrdersController)
await app.init()

if (process.argv[2] === 'write-spec') {
  const options = { title: 'Orders API', version: '2.1.0' }
  const spec = mapToSwaggerSpec(app.getControllersOverview(), options)
  writeFileSync('openapi.json', JSON.stringify(spec, null, 2))
} else {
  await http.listen(3000)
}
```

```bash
npm run build
node dist/main.js write-spec
```

`mapToSwaggerSpec()` takes the list of controllers and the same [options](/swagger/configuration) as `SwaggerController`. You do not need to register `SwaggerController` for it. Call it after `init()`: before that, the app has no routes.

Run the built app, as above. Tools that run TypeScript files directly often drop the types of parameters, and then the document has no types either.

## Ask the running app

If the app already has a `SwaggerController`, call its route. `http.request()` runs a route [inside the process](/webapp/fetch), without a network:

```ts
import { writeFileSync } from 'node:fs'
import { MoostHttp } from '@moostjs/event-http'
import { SwaggerController } from '@moostjs/swagger'
import { Moost } from 'moost'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(SwaggerController /* and your controllers */)
await app.init()

const answer = await http.request('/api-docs/spec.yaml')
writeFileSync('openapi.yaml', await answer!.text())
```

This is also the way to get YAML. From a running server, `curl http://localhost:3000/api-docs/spec.json` does the same.

## Next steps

- [Operation ids](/swagger/operations#operation-ids): good names for generated clients
- [OpenAPI version](/swagger/configuration#openapi-version): 3.0 or 3.1
