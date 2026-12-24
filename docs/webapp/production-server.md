# Production Server

When Moost and a front end live in [one project](./vite#middleware-mode), `vite build` also writes a server. It answers the API, sends the files, and sends or [renders](./ssr) the pages. For an API without a front end, see [Production](./production) instead.

## Start it

```bash
npx vite build
PORT=8080 node dist/server/server.js
```

```text
Server running at http://localhost:8080
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | the port |
| `HOST` | all network interfaces | the address to listen on. Behind a proxy on the same machine use `127.0.0.1` |

- The port in `http.listen(3000)` in your `main.ts` is not used here. The call itself has to be there: it hands your app to the server. If it does not come within 30 seconds, the server logs a warning and runs without the API.
- Both variables are read after `main.ts` was loaded, so `main.ts` can load them from a file, with `dotenv` for example.
- If the port is taken, the process stops with `EADDRINUSE`.
- `app.disposeOnSignals()` in `main.ts` makes it [shut down cleanly](./production#shutdown-time). New projects have it.

## Ship it

The server needs the `dist` folder and the `package.json` (for its `"type": "module"`). All packages are inside `dist/server`, so there is no `node_modules` to copy, unless you [keep some packages out](./bundling).

```dockerfile
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server/server.js"]
```

Put `node_modules` and `dist` in a `.dockerignore` file. What to set for a reverse proxy, HTTPS and visitor addresses is the same as for [every HTTP app](./production#behind-a-reverse-proxy).

::: warning `NODE_ENV` in a `.env` file
A line `NODE_ENV=development` in a `.env` file also counts for `vite build`: you get a development build, with the slow development versions of Vue and other libraries. The plugin warns about it. Keep `NODE_ENV` out of `.env` files.
:::

## Response headers {#response-headers}

Security headers belong on every response, above all on the pages. The [`defaultHeaders`](./headers#security-headers) of `MoostHttp` reach only the routes, so set them for the whole server:

```ts
// vite.config.ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  headers: {
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
  },
})
```

They are sent in development too. Something more specific wins: a header that a route sets, or that [`render`](./ssr-render) returns. A `cache-control` in this list replaces the [cache rules](./assets#caching) of the server.

- `securityHeaders()` from `@moostjs/event-http` gives you a recommended set. Turn its content policy off with `headers: securityHeaders({ contentSecurityPolicy: false })`, because it blocks inline scripts, and set a [policy per page](./csp).
- An invalid name or value stops the server at the start, and the error names the header.
- In development, Vite answers some requests before these headers are set: malformed ones, unknown hosts and CORS preflights.
- Without `middleware: true` the option is ignored, with a warning. Use `defaultHeaders` there.

**The values are fixed when you build.** An environment variable in `vite.config.ts` is read on the machine that builds. For headers that depend on the machine that runs the server, pass them in your own server file, see next.

## Your own server file {#custom-server-entry}

For a log, compression of the pages, or other middleware, write the server file yourself:

```ts
// server.ts
import { createSSRServer } from '@moostjs/vite/server'

const server = await createSSRServer({
  // these replace the headers from vite.config.ts, so name all of them
  headers: {
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    ...(process.env.HTTPS_ONLY && { 'strict-transport-security': 'max-age=31536000' }),
  },
})

server.use((req, res, next) => {
  const start = Date.now()
  res.on('finish', () => console.log(req.method, req.url, res.statusCode, `${Date.now() - start} ms`))
  next()
})

await server.listen()
```

Name it in the plugin options, and the build uses it:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  ssrEntry: '/src/entry-server.ts',
  serverEntry: './server.ts',
})
```

- `npm run dev` does not use this file. To have your middleware in development too, start the file itself: `npm install -D tsx`, then `npx tsx server.ts`. It starts Vite with your config.
- The options of `createSSRServer()` replace those of the plugin. All of them: [reference](./vite-options#createssrserver).
- `listen()` gives you the Node.js server once it listens, and fails if it cannot. In development it takes port and host from the Vite config.

### Middleware

`server.use()` takes a function `(req, res, next)`, as Express does. Each request goes through this order:

1. the `headers`
2. your middleware, in the order in which you added it
3. the Moost routes
4. the files
5. the page

A function that answers and does not call `next()` ends the request there. WebSocket connections do not pass through middleware.

If a function throws (an `async` one too), or calls `next(error)`, the request fails with the `status` or `statusCode` of the error if it is between 400 and 599, else with `500`. The error is logged; the visitor gets no details. In development you see the error page of Vite. Express error handlers with four arguments are not supported: `use()` throws for them.

### Compress the pages {#compress-pages}

Files are [compressed by the build](./assets), and API responses by [`MoostHttp`](./compression). Rendered pages are not compressed. Do it in your reverse proxy, or here:

```bash
npm install compression
npm install -D @types/compression
```

```ts
// server.ts
import { createSSRServer } from '@moostjs/vite/server'
import compression from 'compression'

const server = await createSSRServer()

// the types of this package are made for Express only
const compress = compression() as unknown as Parameters<typeof server.use>[0]
server.use((req, res, next) => (req.url?.startsWith('/api') ? next() : compress(req, res, next)))

await server.listen()
```

The API is left out on purpose: `compression` would also compress the responses that you excluded with [`@Compress(false)`](./compression#secrets-next-to-user-input). Files that are already compressed are left alone.

## Next steps

- [Compression and caching](./assets) of the files
- [Update open pages](./update-open-pages) after a deploy
- [Production](./production): proxy, shutdown, checklist
