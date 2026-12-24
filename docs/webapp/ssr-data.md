# Load Data for a Page

A page that the [server renders](./ssr) usually needs data from your API. Use a normal `fetch('/api/…')`: the same line works on the server and in the browser.

- In the browser it is a request over HTTP.
- On the server it calls the route directly, without the network. Guards, pipes and validation run as for any other request.

## A function for all pages

The data has to travel with the page, or the browser loads it a second time. This function takes care of it:

```ts
// src/ssr-data.ts
import { onMounted, onServerPrefetch, type Ref, ref, useSSRContext } from 'vue'

export function useSsrData<T>(key: string, load: () => Promise<T>) {
  const state = import.meta.env.SSR
    ? (useSSRContext()!.state ??= {})
    : ((window as any).__SSR_STATE__ ?? {})
  const data = ref(state[key]) as Ref<T | undefined>
  delete state[key] // used once: a later visit loads fresh data

  onServerPrefetch(async () => {
    try {
      data.value = state[key] = await load()
    } catch (error) {
      console.error(error) // the browser tries again
    }
  })
  onMounted(async () => {
    if (data.value === undefined) data.value = await load()
  })
  return data
}
```

It needs the `state` line in [`entry-server.ts`](./ssr-render), which every new project has. A page then looks like this:

```vue
<!-- src/pages/Order.vue -->
<script setup lang="ts">
import { useSSRContext } from 'vue'
import { useRoute } from 'vue-router'
import { useSsrData } from '../ssr-data'

const { id } = useRoute().params
const ssr = import.meta.env.SSR ? useSSRContext() : undefined

const order = useSsrData<{ id: number; product: string } | null>(`order-${id}`, async () => {
  const response = await fetch(`/api/orders/${id}`)
  if (response.status === 404) {
    if (ssr) ssr.status = 404
    return null
  }
  return response.json()
})
</script>

<template>
  <h1 v-if="order">{{ order.product }}</h1>
  <h1 v-else-if="order === null">This order does not exist</h1>
</template>
```

The key (`order-7`) must be different for each piece of data on a page. The page answers with a real `404` if `entry-server.ts` [uses `ctx.status`](./ssr-render#status-code-and-redirects).

::: warning The data is in the page
Everybody who opens the page can read `window.__SSR_STATE__` in its source. Let the API return only what the visitor may see.
:::

## The signed-in user

While a page is rendered, your `fetch` calls act for the visitor who asked for the page. They carry the cookies, the `authorization` header, the language and the address of this visitor, so a route behind a [guard](./auth) works without any extra code:

```vue
<!-- src/pages/Me.vue -->
<script setup lang="ts">
import { useSsrData } from '../ssr-data'

const user = useSsrData<{ name: string } | null>('user', async () => {
  const response = await fetch('/api/me')
  return response.ok ? response.json() : null
})
</script>

<template>
  <p v-if="user">Hello {{ user.name }}</p>
  <p v-else-if="user === null">Please sign in</p>
</template>
```

- Cookies that these routes set reach the visitor together with the page.
- `@Ip()` is the address of the visitor, not of your server. So if you limit the number of requests per address, each visitor has a limit of their own.
- The exact list of headers, and how to add your own: [Headers that are taken over](./fetch#header-forwarding).
- To make the calls anonymous, set `ssrFetchForwarding: false` in the [plugin options](./vite-options).

A browser can send only cookies when it opens a page, no `authorization` header. For pages with personal data, keep the session in a cookie.

::: warning Personal pages and caches
A page is sent with `Cache-Control: no-cache`, which still allows a CDN to keep a copy. For pages with personal data, return `headers: { 'cache-control': 'private, no-store' }` from [`render`](./ssr-render#what-it-returns).
:::

## Which calls stay inside the server

| Call on the server | What happens |
|---|---|
| `fetch('/api/orders')` | calls your route |
| `fetch(new URL('http://localhost:3000/api/orders'))`, or a `Request` | calls your route, for the hosts `localhost` and `127.0.0.1`, on any port |
| `fetch('http://localhost:3000/api/orders')` | goes over the network, without the visitor's cookies |
| `fetch('https://api.example.com/rates')` | goes over the network |
| `fetch('/unknown')` | fails with `TypeError: Failed to parse URL from /unknown`, because no route has this address. In a browser this would be a `404` |

So write addresses that begin with `/`. This holds for all of your server code, not only for pages.

If another framework around your app already does this for `fetch`, turn it off with `ssrFetch: false`.

## When loading fails {#when-loading-fails}

The function above catches the error, logs it and sends the page without the data. The browser then tries again.

::: warning Always catch errors in `onServerPrefetch`
With the `errorHandler` of a new project, an error that nobody catches makes the whole page a `500`. Without it, the error stops the dev server, and in production the page is sent without the data.
:::

If a page makes no sense without its data, remove the `try` from the function and show an [error page](./ssr-render#when-rendering-fails) instead. The `errorHandler` in `entry-server.ts` also gets the errors of `onServerPrefetch`.

## Data shared by all visitors

The server renders the pages of all visitors in one process. A variable at the top of a file is the same for all of them. Create stores and other state inside `createApp()` in `src/app.ts`, so that every page gets its own. More in the [Vue documentation](https://vuejs.org/guide/scaling-up/ssr.html#cross-request-state-pollution).

## Your own server, without the plugin {#without-the-plugin}

Only if you render pages with a server of your own, and not with the one from the Vite plugin, connect the two parts yourself:

```ts
import { createServer } from 'node:http'
import { Cookie, enableLocalFetch, Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'

@Controller('api/me')
export class MeController {
  @Get('')
  me(@Cookie('session') session: string | null) {
    return { session }
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
await app.registerControllers(MeController).init()
enableLocalFetch(http) // from now on, fetch('/api/…') calls the routes

async function render() {
  const me = await (await fetch('/api/me')).json()
  return `<p>${me.session ? 'Welcome back' : 'Please sign in'}</p>`
}

// called for every request that no route matches
const pages = http.getServerCb(async (req, res) => {
  const { result, response } = await http.withHttpContext(req, res, () => render())
  for (const cookie of response.getSetCookieStrings()) res.appendHeader('set-cookie', cookie)
  res.setHeader('content-type', 'text/html').end(result)
})
createServer(pages).listen(3000)
```

- `enableLocalFetch(http)` returns a function that undoes it.
- `withHttpContext()` runs your function on behalf of the visitor. Cookies that were set meanwhile are yours to send, as in the loop.

## Next steps

- [Render function](./ssr-render)
- [Call a route from code](./fetch), with more control than `fetch`
- [Authentication](./auth)
