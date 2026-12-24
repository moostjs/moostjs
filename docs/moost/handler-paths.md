# Handler Paths

The full path of a handler depends on the prefixes of all controllers around it. So do not write it down a second time as text: ask Moost for it. You need this for links, for the path of a cookie, or for the settings of another server.

```ts
// session.controller.ts
import { Post } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'
import { Controller, HandlerPaths, MoostInit } from 'moost'

@Controller('session')
export class SessionController {
  private refreshPath = '/'

  @MoostInit()
  readPaths(@HandlerPaths('refresh') paths: string[]) {
    if (!paths.length) throw new Error('refresh() has no route')
    this.refreshPath = paths[0]
  }

  @Post('login')
  login() {
    useResponse().setCookie('refresh', 'token', { path: this.refreshPath, httpOnly: true })
    return { ok: true }
  }

  @Post('refresh')
  refresh() {
    return { ok: true }
  }
}
```

In an app with `globalPrefix: 'api'`, the browser now sends this cookie only to `/api/session/refresh`. If you change a prefix, the cookie follows.

## Three ways to ask

| Form | Use it |
|---|---|
| `@HandlerPaths('refresh') paths: string[]` | as an argument of a [`@MoostInit()`](/moost/app-init) method or a handler |
| `await useHandlerPaths('refresh')` | inside such a method |
| `getHandlerPaths(app, SessionController, 'refresh')` | anywhere, for any controller |

The name is the name of the **method**, not of the route. The first two look in the current controller. In a handler you can leave the name out, and you get the paths of this handler.

The paths are known after the controllers are registered: from the `@MoostInit()` methods on.

## The result is a list

- A controller that is registered at several prefixes gives one path for each. So does a method with several paths. The same path for `GET` and `POST` is listed once.
- Parameters are in braces: `@Get('orders/:id')` gives `/orders/{id}`.
- If nothing matches, the list is empty. Check for it at startup, as above.

All three forms take options as the last argument, to choose among several handlers of one method:

```ts
import { getHandlerPaths, type Moost } from 'moost'
import { SessionController } from './session.controller'

export function postPaths(app: Moost) {
  return getHandlerPaths(app, SessionController, 'refresh', {
    type: 'HTTP',
    predicate: ({ handler }) => (handler as unknown as { method: string }).method === 'POST',
  })
}
```

| Option | Meaning |
|---|---|
| `type` | only handlers of this kind, such as `'HTTP'` or `'CLI'` |
| `predicate` | a function that returns `true` for the handlers you want |

## Next steps

- [List all routes](/moost/controllers#list-all-routes) of the app
- [Startup](/moost/app-init): when these methods run
