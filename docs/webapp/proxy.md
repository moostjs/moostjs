# Proxy Requests

`useProxy()` passes the current request on to another server and sends its answer back. Use it to put an old API behind your own, or to hide a key from the browser.

```bash
npm install @wooksjs/http-proxy
```

```ts
import { All, HttpError } from '@moostjs/event-http'
import { useRequest } from '@wooksjs/event-http'
import { useProxy } from '@wooksjs/http-proxy'
import { Controller, Param } from 'moost'

const UPSTREAM = 'https://api.example.com/v1/'

@Controller('api')
export class ProxyController {
  @All('*')
  async forward(@Param('*') path: string) {
    const { search } = new URL(useRequest().url!, UPSTREAM)
    const target = new URL(UPSTREAM + path + search).href
    if (!target.startsWith(UPSTREAM)) throw new HttpError(404)

    const proxy = useProxy()
    return proxy(target, {
      reqHeaders: { block: ['referer', 'authorization'] },
      reqCookies: { allow: ['session'] },
      resHeaders: { allow: ['etag', 'cache-control'] },
    })
  }
}
```

`GET /api/orders/7?full=1` asks `https://api.example.com/v1/orders/7?full=1`.

::: warning Check the target
The client writes the path. `/api/..%2Fadmin` would leave `/v1/` and reach another part of the other server. The line with `startsWith` refuses that. If a client can influence the **host**, also name the hosts that you allow, as text or as regular expressions: `allowedHosts: ['api.example.com']`. Another host is then refused with `502`. Otherwise somebody can make your server read addresses inside your network.
:::

## What is passed on

The method and the body are passed on by themselves, everything else only if you ask for it:

| Option | Passes on | Without it |
|---|---|---|
| `reqHeaders` | request headers | none, not even the `content-type` of a body |
| `reqCookies` | request cookies | none |
| `resHeaders` | response headers | only `content-type`, and `location` of a redirect |
| `resCookies` | response cookies | none |

All four take the same object:

| Field | Meaning |
|---|---|
| `allow` | names or regular expressions to pass on. Default `'*'`: everything |
| `block` | names or regular expressions to leave out, or `'*'`. Wins over `allow` |
| `overwrite` | values to set: an object, or a function that gets the current values and returns the new ones |

So `reqHeaders: {}` passes on every header, and `reqHeaders: { overwrite: { authorization: 'Bearer …' } }` does too and sets your key. Cookies are never part of `reqHeaders` or `resHeaders`: use the options for cookies.

::: warning Do not give away the login of your users
`authorization` is a request header like any other. Block it, as in the example, unless the other server is yours and needs it. For cookies, name the ones to pass on.
:::

Other options: `method` replaces the method, `debug: true` prints what is sent.

## Change the answer

The proxy gives you a normal fetch `Response`. Return it as it is, or read it and return something else:

```ts
import { Get, HttpError } from '@moostjs/event-http'
import { useProxy } from '@wooksjs/http-proxy'
import { Controller } from 'moost'

@Controller('rates')
export class RatesController {
  @Get('')
  async rates() {
    const proxy = useProxy()
    const response = await proxy('https://api.example.com/v1/rates').catch(() => undefined)
    if (!response?.ok) throw new HttpError(502, 'Rates are not available')
    const rates = (await response.json()) as Record<string, number>
    return { base: 'EUR', rates }
  }
}
```

## What to know

- If the other server cannot be reached, `proxy()` throws, and the client gets a `500`. Catch it, as above, to send a `502`.
- Redirects are not followed. The client gets the `3xx`.
- Do not read the body (`@Body()`) in a handler that proxies the request: it is streamed to the other server and can be read only once.
- If the client leaves early, the request to the other server is stopped.

More: [Wooks guide](https://wooks.moost.org/webapp/proxy).

## Next steps

- [Static files](./static)
- [Authentication](./auth): check the user before you pass the request on
