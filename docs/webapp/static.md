# Static Files

`serveFile()` sends a file from the disk. It sets the type, handles the browser cache, and can send parts of a file, so videos can be skipped and downloads resumed.

```bash
npm install @wooksjs/http-static
```

```ts
import { Get, HttpMethod } from '@moostjs/event-http'
import { serveFile } from '@wooksjs/http-static'
import { Controller, Param } from 'moost'

@Controller('static')
export class StaticController {
  @Get('*')
  @HttpMethod('HEAD', '*')
  serve(@Param('*') path: string) {
    return serveFile(path, {
      baseDir: './public',
      cacheControl: { public: true, maxAge: '10m' },
    })
  }
}
```

`GET /static/img/logo.svg` sends `./public/img/logo.svg`. A file that does not exist is a `404`.

In an app that is built with Vite, the front end is served for you: see the [Vite plugin](./vite).

## Options

| Option | Default | Meaning |
|---|---|---|
| `baseDir` | the folder where the process was started | the folder with the files |
| `index` | none | the file to send for a folder, for example `'index.html'`. Without a slash at the end of the address, the client is redirected first |
| `defaultExt` | none | the extension to try if the path has none: with `'html'`, `/about` sends `about.html` |
| `listDirectory` | `false` | show the content of a folder as a page |
| `cacheControl` | none | the `Cache-Control` header, for example `{ public: true, maxAge: '1d' }`. A number is in seconds |
| `expires`, `pragmaNoCache` | none | the older cache headers |
| `headers` | none | more response headers. They replace the ones that `serveFile` sets, `Content-Type` for example |
| `allowDotDot` | `false` | allow paths that leave `baseDir` |

A folder without `index` or `listDirectory` is a `404`.

::: warning
Leave `allowDotDot` off. It is what stops a request like `/static/../../etc/passwd`: with it off, a path outside of `baseDir` is refused with `403`. Also keep files that nobody should see, such as `.env`, out of `baseDir`: everything in it can be requested.
:::

## What the browser saves

Every file is sent with an `ETag` and a `Last-Modified` date. If the browser has the current version, the answer is a short `304`. With `cacheControl`, it does not even ask during that time. The rules for ranges and conditions are in the [Wooks guide](https://wooks.moost.org/webapp/static#conditional-requests-ranges).

## Protect files

A file route is a route like any other, so [guards](./guards) work:

```ts
import { join } from 'node:path'
import { Authenticate, defineAuthGuard, Get, HttpError } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { serveFile } from '@wooksjs/http-static'
import { Controller, Param } from 'moost'

const tokenGuard = defineAuthGuard({ bearer: {} }, ({ bearer }) => {
  if (bearer !== 'secret') throw new HttpError(401, 'Invalid token')
})

@Authenticate(tokenGuard)
@Controller('invoices')
export class InvoicesController {
  @Get(':id(\\d+)/download')
  download(@Param('id') id: string) {
    useResponse().setHeader('content-disposition', `attachment; filename="invoice-${id}.pdf"`)
    return serveFile(join('invoices', `${id}.pdf`), { cacheControl: { private: true, noCache: true } })
  }
}
```

## Next steps

- [File uploads](./uploads)
- [Proxy requests](./proxy)
- [Security headers](./headers#security-headers)
