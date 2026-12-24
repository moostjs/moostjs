# The Render Function

In a project with [server rendering](./ssr), `src/entry-server.ts` exports a function `render`. The server calls it for each page that a visitor opens, and builds the response from what it returns. Change it to set the page title, answer with a `404`, redirect, or show your own error page.

```ts
// src/entry-server.ts
import type { TSSRRenderResult } from '@moostjs/vite/server'
import { renderToString, type SSRContext } from 'vue/server-renderer'
import { createApp } from './app'

export async function render(url: string): Promise<TSSRRenderResult> {
  const { app, router } = createApp()
  const errors: unknown[] = []
  app.config.errorHandler = (error) => errors.push(error)

  await router.push(url)
  await router.isReady()

  const ctx: SSRContext = {}
  const html = await renderToString(app, ctx)
  if (errors.length > 0) throw errors[0]

  return {
    html,
    state: JSON.stringify(ctx.state ?? {}),
    modules: ctx.modules,
  }
}
```

It is called for `GET` and `HEAD` requests that neither an API route nor a file has answered. `ctx` is the object that your components get from `useSSRContext()`. The lines with `errors` are explained [below](#when-rendering-fails).

## What it returns

Only `html` is required.

| Field | Meaning |
|---|---|
| `html` | the rendered app. Replaces `<!--ssr-outlet-->` in `index.html` |
| `state` | data for the browser, as a JSON string. Replaces `<!--ssr-state-->` with a script that sets `window.__SSR_STATE__` |
| `head` | tags for the `<head>`, as a string. Replaces `<!--ssr-head-->` |
| `modules` | the modules that were rendered, so that their CSS is loaded in time, see [below](#lazy-loaded-pages) |
| `status` | the HTTP status, `200` by default |
| `headers` | more response headers. They win over the [`headers` option](./production-server#response-headers) and over the default `Content-Type: text/html` |
| `nonce` | for a [Content Security Policy](./csp) |

If a mark is missing in `index.html`, that part is left out without an error.

::: warning `html` and `head` are inserted as they are
Vue escapes the text in `html`. In `head`, that is your job: a product name with a `<` in it must not end up there unescaped. `state` is safe with the output of `JSON.stringify`: the server escapes every `<`.
:::

## Title and other head tags {#head-tags}

Put the mark into `index.html`, in place of the `<title>`:

```html
<head>
  <!--ssr-head-->
</head>
```

Then add the tags to what `render` returns. Here the title comes from the route: `meta: { title: 'Orders' }` in `src/router.ts`.

```ts
head: `<title>${router.currentRoute.value.meta.title ?? 'My shop'}</title>`,
```

For descriptions, canonical links and previews in social networks, use a library such as [Unhead](https://unhead.unjs.io). It escapes the values, and its `renderSSRHead(head)` returns the string for `head` as `headTags`.

## Status code and redirects

Without `status`, a page that does not exist is sent with `200`, and search engines keep it. Two changes in `render` give the right answers.

After `await router.isReady()`: a real redirect where the router redirects.

```ts
const route = router.currentRoute.value
if (route.redirectedFrom) {
  return { html: '', status: 302, headers: { location: route.fullPath } }
}
```

In what `render` returns: a `404` for unknown addresses.

```ts
status: route.matched.length > 0 ? (ctx.status ?? 200) : 404,
```

`ctx.status` lets a page decide. In the component, when the API says that the order does not exist:

```ts
const ssr = import.meta.env.SSR ? useSSRContext() : undefined
if (ssr) ssr.status = 404
```

## The request

The second argument tells you about the request:

```ts
import type { TSSRRenderContext, TSSRRenderResult } from '@moostjs/vite/server'

export async function render(url: string, request?: TSSRRenderContext): Promise<TSSRRenderResult> {
  const german = request?.headers['accept-language']?.startsWith('de')
  return { html: german ? '<h1>Hallo</h1>' : '<h1>Hello</h1>', headers: { vary: 'accept-language' } }
}
```

| Field | Meaning |
|---|---|
| `headers` | the request headers |
| `method` | `GET` or `HEAD`. For `HEAD` the page is rendered too, and its body is left out |
| `req` | the request object of Node.js, for everything else |

You do not need it to load data for the signed-in user: that works [by itself](./ssr-data#the-signed-in-user).

## Lazy-loaded pages {#lazy-loaded-pages}

A page that is loaded with `import()` has its CSS in a file of its own, and `index.html` does not know this file. Without help, visitors see the page without styles for a moment. That is what `modules` is for: return `ctx.modules`, and the server adds the `<link>` tags for the CSS and the JavaScript of these components.

- The tags come right before `</head>`, so this CSS comes after the CSS of the entry.
- In development `modules` is ignored.
- With another framework than Vue, return the ids of the rendered modules: their paths, relative to the project folder.

## When rendering fails

Two things can go wrong, and they behave differently:

- **`render` throws.** The error is logged, and the visitor gets a `500` with the plain text `Internal Server Error`, which no browser or CDN keeps (`Cache-Control: no-store`). In development, the text is the error message.
- **A component throws.** By itself, Vue then logs the error in production, leaves the place of the component empty, and goes on. The visitor gets an incomplete page with status `200`.

The `errors` lines in the function above turn the second case into the first. Every new project has them: keep them when you change the function.

To show a page of your own, rename your `render` to `renderPage`, remove its `export`, and add a new `render` below it:

```ts
export async function render(url: string): Promise<TSSRRenderResult> {
  try {
    return await renderPage(url)
  } catch (error) {
    console.error(error)
    return {
      status: 500,
      html: '<h1 data-error>Something went wrong</h1><p>Please try again in a minute.</p>',
      headers: { 'cache-control': 'no-store' },
    }
  }
}
```

Keep the error page free of Vue components: they could fail for the same reason. The browser still runs `src/entry-client.ts` on it, which would mix the app into your text. The `data-error` mark prevents that:

```ts
// src/entry-client.ts
if (!document.querySelector('[data-error]')) {
  router.isReady().then(() => app.mount('#app'))
}
```

## Next steps

- [Load data](./ssr-data)
- [Content Security Policy](./csp)
- [Compression and caching](./assets) of the files and the pages
