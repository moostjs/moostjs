# File Compression and Caching

The [production server](./production-server) sends compressed files and tells the browser how long to keep them. Both work without any settings. Read on if you want to change that, or if you have a CDN in front.

## Compression

`vite build` writes two compressed copies next to each file in `dist/client`: one for brotli (`.br`) and one for gzip (`.gz`). The server sends the one that the browser accepts. Because it is done once, during the build, it uses the strongest level and costs nothing per request.

- Compressed are text formats: JavaScript, CSS, HTML, SVG, JSON, XML, plain text, WebAssembly, and `.ico`, `.ttf` and `.otf`. Files from `public/` are included.
- Left out are files below 1024 bytes, source maps, and formats that are compressed already, such as PNG and WOFF2. A copy that would not be smaller is not written.
- A copy that another plugin has made stays as it is.

Change it in the plugin options, or turn it off with `precompress: false`:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  precompress: { gzip: false, threshold: 2048 },
})
```

Only files are covered. For the rest, see [compression of API responses](./compression) and [of rendered pages](./production-server#compress-pages).

## Caching {#caching}

| What | `Cache-Control` | Effect |
|---|---|---|
| files in `/assets/` | `public, max-age=31536000, immutable` | the browser keeps them for a year and never asks again. Vite puts a hash of the content into their names, so a changed file has a new name |
| other files, from `public/` for example | `no-cache` | the browser asks each time. An unchanged file gets a short `304` |
| pages | `no-cache` | the browser asks each time, so it sees a new release at once |

Change one group and keep the others, or turn all of it off with `cacheControl: false`:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  cacheControl: { files: 'public, max-age=3600' },
})
```

A `cache-control` header that your middleware, the [`headers` option](./production-server#response-headers) or [`render`](./ssr-render) sets always wins. This is how you give one page its own rule.

::: warning Do not use `public/assets/`
Files in there keep their name, but are sent as if they never change. A visitor who has the old version keeps it for a year. Put such files into another folder of `public/`.
:::

## Load the app earlier

Some pages begin with a very small script that shows something at once and then loads the app:

```ts
// src/entry-client.ts
showFrame() // a function of yours
void import('./app')
```

The browser learns about the files of the app only when this script runs, which costs one more trip to the server. Name the file in `preload`, and the browser loads both at the same time:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  prefix: '/api',
  preload: ['/src/app.ts'],
})
```

The build adds links to `index.html` for this file, for what it imports, and for its styles. The app still starts when your script says so. A file that no page loads stops the build.

Name only what every visitor needs. With [`ssrEntry`](./ssr) the option is not allowed: a rendered page links the files it needs by itself.

## Change it when the server starts

The settings are fixed by the build. In a [server file of your own](./production-server#custom-server-entry) you can still change them:

```ts
// server.ts
import { createSSRServer } from '@moostjs/vite/server'

const server = await createSSRServer({
  precompressed: false, // do not look for the .br and .gz copies
  cacheControl: { html: 'no-store' }, // added to what the plugin has set
})
await server.listen()
```

## Next steps

- [All fields of `precompress` and `cacheControl`](./vite-options#precompress)
- [Update open pages](./update-open-pages) after a deploy
- [Static files](./static) that a route sends, with access rules
