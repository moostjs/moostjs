# Vite Plugin

[Vite](https://vite.dev) runs your code while you develop, and builds it for production. `@moostjs/vite` makes it work with a Moost app. There are two ways to use it:

- **Backend only.** Your app is an API. You get a dev server that takes over every change you save, and a build.
- **API and front end in one project.** Vite serves the pages, Moost answers the API, both on one port. If you like, the server also [renders the pages](./ssr).

## Start a new project

| Command | What you get |
|---|---|
| `npm create moost@latest my-app -- --http` | backend only, see the [Quick Start](/moost/quick-start) |
| `npm create moost@latest my-app -- --ssr` | a Vue front end with server rendering, see the [SSR Quick Start](./ssr) |
| `npm create moost@latest my-app -- --pwa` | a Vue front end that people can install, see [Installable App](./pwa) |

The plugin is set up in all of them. The rest of this page is for a project that you already have, and for the settings.

## Prepare an existing project

```bash
npm install moost @moostjs/event-http
npm install -D @moostjs/vite
```

You need Vite 8, and `"type": "module"` in your `package.json`, because the build writes ES modules. Moost uses decorators, so add two flags to the `tsconfig.json` that covers your server files:

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

- Without the first flag, Vite stops with `Decorators are not valid here`. Without the second one, Moost does not know which class a constructor asks for.
- A Vue or React project made with `create-vite` has several of these files. The right one is `tsconfig.app.json`, because it includes `src`. Also set `"erasableSyntaxOnly": false` there, or TypeScript refuses `constructor(private orders: OrdersService)`. Add `"node"` to `types` if your server code uses `process` or other parts of Node.js.

## Backend only

```ts
// vite.config.ts
import { moostVite } from '@moostjs/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [moostVite({ entry: '/src/main.ts' })],
})
```

`entry` is the file that starts your app:

```ts
// src/main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost, Param } from 'moost'

@Controller()
export class AppController {
  @Get('hello/:name')
  hello(@Param('name') name: string) {
    return `Hello ${name}`
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(AppController).init()
await http.listen(3000)
```

- `npx vite` starts the dev server on port 3000. The port comes from the Vite config (`server.port`), not from `listen()`.
- `npx vite build` writes `dist/main.js`. `node dist/main.js` starts it, now on the port in `listen()`.

The build contains your own code only; the packages stay in `node_modules`. It runs on Node.js 20.19 and newer, whatever version made the build. For another target, set `build.target`. How to ship it: [Production](./production).

## API next to a front end {#middleware-mode}

This works with every front end that Vite can build. The example adds an API to a Vue project.

**1.** Write the server. It has its own entry file, apart from the one for the browser:

```ts
// src/api/main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost, Param } from 'moost'

@Controller('api/orders')
export class OrdersController {
  @Get(':id')
  find(@Param('id') id: string) {
    return { id, product: 'Keyboard' }
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(OrdersController).init()
await http.listen(3000)
app.disposeOnSignals()
```

**2.** Add the plugin with `middleware: true`:

```ts
// vite.config.ts
import { moostVite } from '@moostjs/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    vue(),
    moostVite({
      entry: '/src/api/main.ts',
      middleware: true,
      prefix: '/api',
    }),
  ],
})
```

**3.** Run it. `npm run dev` serves the pages and the API together:

```bash
curl localhost:5173/api/orders/7
```

```json
{"id":"7","product":"Keyboard"}
```

**4.** Build it. The build also makes a [production server](./production-server) for the pages, the files and the API. Add a script for it, because `vite preview` does not know your API:

```json
"scripts": {
  "start": "node dist/server/server.js"
}
```

It listens on the port in the `PORT` variable, or on 3000. The number in `listen()` is not used here.

## Which address belongs to the API {#prefix}

`prefix` names the part of the site that Moost answers. It can be a list: `prefix: ['/api', '/.well-known']`.

| Request | Answer |
|---|---|
| outside of the prefix, `/about` | the front end. Moost is not asked |
| under the prefix, a route matches | the route |
| under the prefix, no route matches | `404` as JSON. A mistyped API address does not return a page |
| under the prefix, no route, but a file in `public/` has this name | the file |

- `prefix` does not change your routes. The controllers still need `api` in their own path, as above.
- With `prefixFallthrough: true`, an address under the prefix that no route matches gets a page instead of the `404`.
- **Without `prefix`**, Moost is asked first for every request, and the front end answers the rest.
- A page never answers a `HEAD` request for the address of a `@Get` route. The answer is `404`, as in [every Moost app](./routing).

The rules are the same in development and in production.

## Tests

[Vitest](https://vitest.dev) can use the same `vite.config.ts`. The plugin does not start your app there: a test starts what it needs, see [Testing](/moost/testing).

## WebSockets

An app with [WebSockets on the HTTP server](/wsapp/integration) needs no settings, neither in development nor in production. Every WebSocket connection goes to your app, whatever its path: `prefix` does not matter here. In development, the connections of Vite itself (hot reload, `server.proxy`) keep working.

## Response headers {#response-headers}

`headers: { 'x-frame-options': 'DENY' }` sets headers for everything that the server sends: pages, files and API. See [Production Server](./production-server#response-headers).

## SSR bundle size {#ssr-bundle-size}

When the front end and the API are built together, every package is put into `dist/server`. How to keep some of them out, and what the warning about split packages means: [Bundling](./bundling).

## The other pages

- <a id="hot-module-replacement"></a>[Hot reload](./hot-reload): what happens when you save a file, and what is kept
- [SSR Quick Start](./ssr), then the [render function](./ssr-render), [loading data](./ssr-data) and a [content policy](./csp): pages that the server renders
- <a id="custom-server-entry"></a>[Production Server](./production-server): start it, ship it, add middleware
- <a id="compression-and-caching"></a>[Compression and caching](./assets) of the files
- <a id="reloading-open-pages-after-a-deploy"></a>[Update open pages](./update-open-pages) after a deploy
- [Installable App](./pwa): people install your app, and it opens without a network
- <a id="dev-server-one-runtime-copy"></a>[Bundling](./bundling): keep packages out of the build
- <a id="options"></a>[Vite plugin options](./vite-options): all of them, with their defaults
