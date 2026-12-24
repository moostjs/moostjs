# Client Address behind a Proxy

Behind nginx, Caddy, a load balancer or a CDN, every request seems to come from the proxy. Tell the app which proxies to trust, and `@Ip()` gives you the visitor's address.

```ts
// src/main.ts
import { Get, Ip, MoostHttp } from '@moostjs/event-http'
import { useRequest } from '@wooksjs/event-http'
import { Controller, Moost } from 'moost'

@Controller('visitor')
export class VisitorController {
  @Get('')
  who(@Ip() ip: string) {
    const { protocol, host } = useRequest()
    return { ip, protocol: protocol(), host: host() }
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp({ trustProxy: 1 })) // one proxy in front
await app.registerControllers(VisitorController).init()
await http.listen(3000)
```

```bash
curl http://localhost:3000/visitor \
  -H 'x-forwarded-for: 6.6.6.6, 203.0.113.9' -H 'x-forwarded-proto: https' -H 'x-forwarded-host: shop.example.com'
# {"ip":"203.0.113.9","protocol":"https","host":"shop.example.com"}
```

The proxy appends the address it sees at the end of `X-Forwarded-For`. Everything before that was sent by the client, who can write anything there. So Moost reads from the right and stops at the first address that you do not trust.

By default no proxy is trusted: the headers are ignored, and `@Ip()` is the address that is connected to your app.

## What to trust

| `trustProxy` | Meaning |
|---|---|
| `false` | nothing (default) |
| `1`, `2`, … | that many proxies in front of the app |
| `['loopback', '10.0.0.0/8']` | proxies with these addresses |
| `{ addresses: '10.0.0.0/8', hops: 1 }` | both: these addresses, but at most so many. For clients that are in the same network as the proxy |
| `(address, hop) => boolean` | your own rule; hop `0` is the nearest one |

If your proxies send the standard `Forwarded` header instead of `X-Forwarded-*`, add `proxyHeaders: 'forwarded'`. Only one of the two is read.

::: warning
Trust a proxy only if every request comes through it. If clients can also reach the app directly, they can choose their address: they send the header themselves. The same happens if you trust more proxies than there are.
:::

The [Wooks guide](https://wooks.moost.org/webapp/proxy-trust) covers a CDN in front of a load balancer, and every form of the option.

## What you get

- `@Ip()` and `useRequest().getIp()`: the client. An IPv4 address is written as such (`203.0.113.9`, not `::ffff:203.0.113.9`).
- `''` means unknown: the proxy sent something that is not an address, or the request came [from code](./fetch) without one.
- `useRequest().protocol()` and `.host()` follow the same setting. The host is still chosen by the client: compare it with your own domains before you build links from it.
- `@IpList()` gives the raw addresses, unchecked. Use it for logs, never to decide who may do something.

## Next steps

- [Production](./production)
- [Authentication](./auth)
