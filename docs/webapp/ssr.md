# SSR Quick Start

You create a project with a Vue front end and a Moost API, and add a page that the server renders. It takes about ten minutes.

**Server-side rendering (SSR)** means that the server runs your Vue components and sends the finished HTML. Visitors see the page before its JavaScript has loaded, and search engines can read it. The browser then loads the same components and connects them to the HTML that is already there. This step is called **hydration**.

You need SSR for public pages: a shop, a blog, a product site. An app behind a login usually does well without it, see [SSR or not](#ssr-or-not).

## 1. Create the project

You need Node.js 20.19 or newer (with Node.js 22: 22.12 or newer).

```bash
npm create moost@latest my-shop -- --ssr
```

The command asks if you want a linter. Press Enter: you do not need it now.

```bash
cd my-shop
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The first box on the page shows data that the server loaded from your API while it rendered the page.

## 2. The files

| File | What it does |
|---|---|
| `src/main.ts` | starts the Moost app |
| `src/controllers/` | the API |
| `src/pages/`, `src/router.ts` | the Vue pages and their addresses |
| `src/app.ts` | creates the Vue app, for the server and for the browser |
| `src/entry-server.ts` | renders a page on the server |
| `src/entry-client.ts` | starts Vue in the browser |
| `index.html` | the HTML around every page. `<!--ssr-outlet-->` marks the place for the rendered page, `<!--ssr-state-->` the place for its data |
| `vite.config.ts` | connects all of this |

The part of `vite.config.ts` that matters:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true, // Moost answers the API, Vite does the rest
  prefix: '/api', // the addresses of the API
  ssrEntry: '/src/entry-server.ts',
})
```

## 3. Add a route to the API

```ts
// src/controllers/orders.controller.ts
import { Get } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('api/orders')
export class OrdersController {
  @Get('')
  list() {
    return [
      { id: 1, product: 'Keyboard' },
      { id: 2, product: 'Lamp' },
    ]
  }
}
```

Register it in `src/main.ts`: add the import, and add the class to the call that is already there.

```ts
import { OrdersController } from './controllers/orders.controller'

app.registerControllers(ApiController, OrdersController)
```

## 4. Add a page that shows the data

```vue
<!-- src/pages/Orders.vue -->
<script setup lang="ts">
import { onMounted, onServerPrefetch, ref, useSSRContext } from 'vue'

interface Order {
  id: number
  product: string
}

// on the server: an object that entry-server.ts reads after rendering
// in the browser: the data that the server wrote into the page
const ssr = import.meta.env.SSR ? useSSRContext()! : { state: (window as any).__SSR_STATE__ }
const orders = ref<Order[] | undefined>(ssr.state?.orders)

async function load() {
  orders.value = await (await fetch('/api/orders')).json()
}

onServerPrefetch(async () => {
  await load()
  ssr.state = { ...ssr.state, orders: orders.value }
})

onMounted(() => {
  if (!orders.value) load()
})
</script>

<template>
  <h1>Orders</h1>
  <ul>
    <li v-for="order in orders" :key="order.id">{{ order.product }}</li>
  </ul>
</template>
```

Add its address to the list in `src/router.ts`:

```ts
{ path: '/orders', component: () => import('./pages/Orders.vue') },
```

Now ask for the page as a search engine does, without running any JavaScript:

```bash
curl localhost:3000/orders
```

The answer contains the list, and below it the data:

```html
<h1>Orders</h1><ul><!--[--><li>Keyboard</li><li>Lamp</li><!--]--></ul>
```

```html
<script>window.__SSR_STATE__={"orders":[{"id":1,"product":"Keyboard"},{"id":2,"product":"Lamp"}]}</script>
```

What happened:

1. `onServerPrefetch` ran on the server. Its `fetch('/api/orders')` called your controller directly, without the network.
2. The server wrote the page and the data into `index.html`.
3. In the browser, the component starts with this data, so it does not load it again.
4. If the visitor comes to the page by a link inside the app, no server renders it. Then `onMounted` loads the data over HTTP.

If the dev server stops with `Failed to parse URL from /api/orders`, no route has this address: look at the path in the controller, and if the controller is registered.

If several pages do this, move the code to a function: [Load data](./ssr-data).

## 5. Build it and start the server

```bash
npm run build
npm start
```

The build writes everything to `dist`: the files for the browser and the server. `npm start` runs `node dist/server/server.js` on port 3000. How to deploy it: [Production Server](./production-server).

## SSR or not {#ssr-or-not}

Without SSR, the server sends an almost empty page, and the browser builds the content. This is called a single-page application (SPA).

| | SSR | SPA |
|---|---|---|
| The visitor first sees | the finished page | an empty page, until the JavaScript has run |
| A search engine | reads the content in the HTML | must run the JavaScript first |
| Your components run | on the server and in the browser | in the browser only |

The last line is the price of SSR: a component must not touch `window` or `document` while it is created, only in `onMounted` or in an event handler.

For a new SPA, run `npm create moost@latest` without `--ssr`, choose *Vue + Moost*, and answer *No* to SSR. To turn an SSR project into an SPA:

1. Remove `ssrEntry` from `vite.config.ts` and delete `src/entry-server.ts`.
2. In `src/app.ts`, import `{ createApp as createVueApp }` from `vue` in place of `createSSRApp`, and write `const app = createVueApp(App)`. Otherwise Vue looks for a rendered page and warns about a mismatch.

The two `<!--ssr-…-->` marks in `index.html` can stay: without SSR they do nothing.

For the way back, do the opposite. A complete `entry-server.ts` is on the [next page](./ssr-render).

## Next steps

- [Render function](./ssr-render): title, status code, redirects, your own error page
- [Load data](./ssr-data): the signed-in user, errors, what must not be in the page
- [Content Security Policy](./csp)
