# Body Limits

Moost refuses request bodies that are too large, too slow, or that blow up when they are unpacked. This is on by default. Change the limits for the whole app, for a controller or for a single route.

```ts
import { MoostHttp } from '@moostjs/event-http'

export const http = new MoostHttp({
  requestLimits: {
    maxInflated: 2 * 1024 * 1024, // 2 MB is enough for this API
  },
})
```

| Option | Default | Limits | Refused with |
|---|---|---|---|
| `maxInflated` | 10 MB | the size of the body, after unpacking | `413` |
| `maxCompressed` | 1 MB | the size of a compressed body, before unpacking | `413` |
| `maxRatio` | 100 | how many times larger a compressed body may become | `413 Compression ratio too high` |
| `readTimeoutMs` | 10,000 | how long the client may send nothing, in milliseconds; `0` turns it off | `408 Request body timeout` |

Sizes are in bytes. A limit takes effect when the body is read, so a route that does not ask for the body does not refuse it.

A body with a `Content-Encoding` that Moost does not know is a `415`, one that cannot be unpacked is a `400`.

## One route or one controller

```ts
import { Body, BodyReadTimeoutMs, BodySizeLimit, CompressedBodySizeLimit, Post } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('imports')
@BodySizeLimit(20 * 1024 * 1024)
export class ImportsController {
  @Post('')
  @BodySizeLimit(50 * 1024 * 1024) // maxInflated
  @CompressedBodySizeLimit(10 * 1024 * 1024) // maxCompressed
  @BodyReadTimeoutMs(60_000) // readTimeoutMs
  import(@Body() rows: unknown[]) {
    return { received: rows.length }
  }
}
```

The most specific one wins: method, then controller, then [global interceptor](#from-a-shared-package), then `requestLimits`.

The limits act on HTTP requests only. CLI commands, workflow steps and WebSocket messages of the same controller are left alone.

## Files

Do not raise the limit to receive files: `@Body()` keeps the whole body in memory. Use [`@UploadedFile()`](./uploads) with its own `maxSize`.

## From a shared package

If several apps get their limits from a package of yours, apply them as global interceptors:

```ts
import {
  globalBodyReadTimeoutMs,
  globalBodySizeLimit,
  globalCompressedBodySizeLimit,
} from '@moostjs/event-http'
import type { Moost } from 'moost'

export function applySharedLimits(app: Moost) {
  app.applyGlobalInterceptors(
    globalBodySizeLimit(20 * 1024 * 1024),
    globalCompressedBodySizeLimit(5 * 1024 * 1024),
    globalBodyReadTimeoutMs(15_000),
  )
}
```

## Next steps

- [File uploads](./uploads)
- [CORS and security headers](./headers)
- [Errors](./errors): change the text of these answers
