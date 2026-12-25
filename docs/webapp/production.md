# Production

This page takes an HTTP app from the [Quick Start](/moost/quick-start) to a server: build, start, ship, stop. For an app where Vite also serves the pages, see [Production server](./production-server).

## Prepare the entry

Two things belong in `main.ts`: the port comes from the environment, and the app shuts down cleanly.

```ts
// src/main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'

@Controller()
export class AppController {
  @Get('health')
  health() {
    return 'ok'
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(AppController).init()

const port = Number(process.env.PORT ?? 3000)
await http.listen(port)
app.getLogger('app').info(`Listening on port ${port}`)

app.disposeOnSignals()
```

- `init()` comes before `listen()`, so the server takes no request before the routes exist.
- `disposeOnSignals()` handles `SIGTERM` and `SIGINT`: the server takes no new connections, running requests finish, your [dispose hooks](/moost/app-dispose) run, and the process ends.

## Build and start

```bash
npm run build
PORT=8080 node dist/main.js
```

The build writes `dist/main.js`. It contains your code only. The packages in `dependencies` stay outside, so the server needs `node_modules` too.

Do not write `NODE_ENV=development` into a `.env` file: `vite build` reads it too and makes a development build.

Add a script to `package.json`:

```json
"scripts": {
  "start": "node dist/main.js"
}
```

## Docker

```dockerfile
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

Put `node_modules` and `dist` in a `.dockerignore` file. Then:

```bash
docker build -t orders .
docker run -p 3000:3000 orders
```

`docker stop` sends `SIGTERM`: the app finishes its running requests, runs the dispose hooks and ends with the exit code 143.

## Without Docker

Copy `dist`, `package.json` and the lock file to the server, run `npm ci --omit=dev` there, and start `node dist/main.js` with a process manager such as systemd. It has to restart the app when it fails, set the environment, and send `SIGTERM` to stop it.

## Shutdown time

A running request has 5 seconds to finish, then its connection is closed. Change it with `disposeTimeout`, in milliseconds:

```ts
import { MoostHttp } from '@moostjs/event-http'

export const http = new MoostHttp({ disposeTimeout: 8000 })
```

Keep it below the time that your platform waits before it kills the process: 10 seconds for `docker stop`, 30 seconds for Kubernetes. An open [event stream](./response#streams-and-server-sent-events) always takes the whole time, unless you [end it first](/moost/app-dispose#drain-hooks).

## Behind a reverse proxy

Moost speaks plain HTTP. In front of it, nginx, Caddy or a load balancer takes care of HTTPS. With nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

- Set `trustProxy: 1`, or every visitor has the address of the proxy: [Client address behind a proxy](./client-ip).
- Let only the proxy reach the app. On the same machine, listen on this machine only: `http.listen(port, '127.0.0.1')`.
- Node.js closes an unused connection after 5 seconds. A load balancer that keeps it longer (often 60 seconds) then runs into a closed connection and answers `502`. Raise the time above that of the load balancer:

```ts
import { MoostHttp } from '@moostjs/event-http'

const http = new MoostHttp()
await http.listen(3000)
http.getHttpApp().getServer()!.keepAliveTimeout = 65_000
```

## Before you go live

- [CORS and security headers](./headers)
- [Body limits](./security)
- [Compression](./compression), in the app or in the proxy
- [Logging](/moost/logging) and [OpenTelemetry](/otel/)
- Several instances: what you keep in the memory of one process, the others do not see. Put sessions and caches in a shared store. Aooth has [stores for its sessions](https://aooth.moost.org/auth/stores).
