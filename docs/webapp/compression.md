# Compression

Compressed responses are smaller and arrive faster. Moost compresses with brotli or gzip, whichever the client accepts. It is off by default.

```ts
import { MoostHttp } from '@moostjs/event-http'

export const http = new MoostHttp({ compression: true })
```

::: tip One layer only
If your reverse proxy, your CDN or a middleware already compresses, leave this off.
:::

## Options

Pass an object instead of `true`:

| Option | Default | Meaning |
|---|---|---|
| `threshold` | `1024` | bodies with fewer bytes are not compressed |
| `encodings` | `['br', 'gzip']` | what to offer; the order decides when the client likes both equally |
| `brotliQuality` | `4` | 0 to 11: smaller but slower |
| `gzipLevel` | `6` | 0 to 9: smaller but slower |
| `filter` | `isCompressibleType` | `(contentType, response) => boolean`: which types to compress. By default text, JSON, XML, JavaScript, SVG and the like |

Never compressed: streams, a returned fetch `Response`, `text/event-stream`, a body without a `Content-Type`, the statuses `204`, `206` and `304`, a response that already has a `Content-Encoding` or says `Cache-Control: no-transform`, and [calls from code](./fetch).

## One route or one controller

`@Compress()` changes the setting for a method or for a whole controller:

```ts
import { Compress, Get } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('reports')
export class ReportsController {
  @Get('year')
  @Compress({ brotliQuality: 6, threshold: 4096 })
  year() {
    return Array.from({ length: 365 }, (_, day) => ({ day, orders: day * 3 }))
  }

  @Get('token')
  @Compress(false)
  token() {
    return { token: 'secret', padding: 'x'.repeat(2000) }
  }
}
```

| Argument | Effect |
|---|---|
| none, or `true` | compress, also when the app has compression off |
| `false` | never compress this response |
| an object | compress with these options; the others come from the app |

A `@Compress` on the method replaces the one on the controller. It also applies to the error responses of the route. Unknown addresses (`404`) follow the setting of the app.

To decide while the handler runs, call `useResponse().setCompression(false)` (from `@wooksjs/event-http`).

## Secrets next to user input

::: warning BREACH
The size of a compressed response can reveal a secret in it. This is possible when the body contains **both** a secret (a CSRF token, an API key) and text that somebody else can choose (a search term that you repeat). Put `@Compress(false)` on such routes, or send the two in separate responses.
:::

The [Wooks guide](https://wooks.moost.org/webapp/compression#security-breach) explains the attack.

## JSON that is already a string

A JSON string from a cache is compressed too, if you return it as a string with its type. Do not wrap it in `new Response(…)`.

```ts
import { Get, prerenderJson, SetHeader } from '@moostjs/event-http'
import { Controller } from 'moost'

const cached = JSON.stringify({ items: ['lamp', 'chair'] })
const catalog = prerenderJson({ items: ['lamp', 'chair'] }, { etag: true })

@Controller('catalog')
export class CatalogController {
  @Get('cached')
  @SetHeader('content-type', 'application/json')
  fromCache() {
    return cached
  }

  @Get('')
  all() {
    return catalog
  }
}
```

`prerenderJson()` is for a large object that many requests return unchanged. It is serialized once, and compressed once per method. Do not change the object afterwards. Details in the [Wooks guide](https://wooks.moost.org/webapp/prerendered-json).

## Next steps

- [Production](./production)
- [Responses](./response)
- [How Wooks compresses](https://wooks.moost.org/webapp/compression): the full rules, `Vary`, `ETag`, speed
