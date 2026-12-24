# Content Security Policy

A **Content Security Policy (CSP)** is a response header that tells the browser which scripts and styles it may run. If somebody manages to put their own script into one of your pages, the browser refuses it. This page is for apps with [server rendering](./ssr); for an app without it, see [the end](#without-server-rendering).

A rendered page has scripts inside the HTML, for example the one with the data. The browser must be able to tell them from foreign ones. For that, every response gets a random value, the **nonce**: it is in the header and on each script of yours.

## Set it up

**1.** Tell Vite to mark its own tags. The value is only a placeholder, the server replaces it:

```ts
// vite.config.ts
export default defineConfig({
  html: { cspNonce: 'CSP_NONCE' },
  // … plugins
})
```

**2.** Create a nonce for each page, and return it together with the header. In [`render`](./ssr-render):

```ts
// src/entry-server.ts
import { randomBytes } from 'node:crypto'

// inside render(), before it returns
const nonce = randomBytes(16).toString('base64')
const policy = [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}'`,
  `style-src 'self' 'nonce-${nonce}'`,
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
]
return {
  html,
  state: JSON.stringify(ctx.state ?? {}),
  modules: ctx.modules,
  nonce,
  headers: { 'content-security-policy': policy.join('; ') },
}
```

The response then looks like this:

```http
content-security-policy: default-src 'self'; script-src 'self' 'nonce-f5seT/KYPK4pdv480c2Vsw=='; …
```

```html
<script nonce="f5seT/KYPK4pdv480c2Vsw==">window.__SSR_STATE__={"orders":[…]}</script>
```

Open the page and look at the console of the browser: it names everything that the policy blocks. It works the same in development and in production.

## What the lines are for

| Line | Why |
|---|---|
| `script-src`, `style-src` | your own files, and the tags with the nonce |
| `style-src-attr 'unsafe-inline'` | Vue writes `:style` and `v-show` as `style="…"` into the HTML. Without this line the browser ignores them, and `:style` stays without effect. Leave it out if you use neither |
| `img-src … data:` | Vite puts small images into the code as `data:` addresses |

Add the domains that your page uses: `connect-src` for APIs, `img-src` and `font-src` for a CDN.

## Your own tags

- An inline script or style that you return in [`head`](./ssr-render#head-tags) needs the nonce too: `` `<script nonce="${nonce}">…</script>` ``. Data in `<script type="application/ld+json">` does not.
- Scripts and styles that stand in `index.html` get it from Vite.
- A nonce may contain letters, digits, `+`, `/`, `-`, `_`, and `=` at the end. With anything else the page fails with a `500`.

::: warning
- Create the nonce inside `render`, never once for the whole server. A nonce that somebody can guess protects nothing.
- Never write the placeholder (`CSP_NONCE`) into the policy. It is the same in every response, and it stays in the page when `render` returns no nonce.
- A page with a nonce must not be kept by a CDN, or many visitors get the same one.
- Set `cspNonce` in your own `vite.config.ts`. If another plugin sets it, the production server does not know the value.
:::

## Without server rendering {#without-server-rendering}

The page is then a file that is the same for everybody, so there can be no nonce. A fixed policy is enough if your `index.html` has no inline scripts and styles. Move them into files first: a new project has a `<style>` there. Then set the policy in the [`headers` option](./production-server#response-headers), and only for the build, because the dev server of Vite adds inline styles:

```ts
// vite.config.ts
import { moostVite } from '@moostjs/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  plugins: [
    vue(),
    moostVite({
      entry: '/src/main.ts',
      middleware: true,
      prefix: '/api',
      headers:
        command === 'build'
          ? { 'content-security-policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'" }
          : {},
    }),
  ],
}))
```

## Next steps

- [Security headers](./headers#security-headers) for the API
- [Render function](./ssr-render)
- [CSP on MDN](https://developer.mozilla.org/docs/Web/HTTP/Guides/CSP)
