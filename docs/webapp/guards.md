# Guards and Roles

[Authentication](./auth) finds out who the user is. A guard decides what this user may do. It is an [interceptor](/moost/interceptors) that runs before the handler and throws to refuse the request.

The examples use `useUser()`, `signInWith()` and `tokenGuard` from the [authentication page](./auth#_1-check-the-token-remember-the-user).

## Require a role

```ts
// src/require-role.ts
import { HttpError } from '@moostjs/event-http'
import { defineBeforeInterceptor, Intercept, TInterceptorPriority } from 'moost'
import { useUser } from './auth'

export const RequireRole = (role: string) =>
  Intercept(
    defineBeforeInterceptor(() => {
      if (!useUser().roles.includes(role)) {
        throw new HttpError(403, `Role "${role}" required`)
      }
    }, TInterceptorPriority.AFTER_GUARD),
  )
```

`Intercept(…)` turns the guard into a decorator for controllers and methods:

```ts
// src/articles.controller.ts
import { Authenticate, Delete, Get } from '@moostjs/event-http'
import { Controller, Param } from 'moost'
import { tokenGuard } from './auth'
import { RequireRole } from './require-role'

@Authenticate(tokenGuard)
@Controller('articles')
export class ArticlesController {
  @Get('')
  list() {
    return [{ id: 1 }] // every signed-in user
  }

  @RequireRole('admin')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return { deleted: id } // admins only
  }
}
```

```bash
curl -X DELETE http://localhost:3000/articles/1 -H 'authorization: Bearer token-ann'
# 200 {"deleted":"1"}

curl -X DELETE http://localhost:3000/articles/1 -H 'authorization: Bearer token-bob'
# 403 {"statusCode":403,"message":"Role \"admin\" required","error":"Forbidden"}
```

::: tip Why `AFTER_GUARD`
Authentication runs with the priority `GUARD`. With `AFTER_GUARD` the role is always checked after it, however you order the decorators. Two interceptors with the same priority run in the order in which they are written, the controller's first.
:::

Permissions instead of roles work the same way: compare with a list of permissions. If a role should also decide which rows and columns of a table somebody sees, take the [roles of Aooth](https://aooth.moost.org/arbac/).

## Guards add up

Guards of the controller and of the method **all** run. `@RequireRole('editor')` on the controller and `@RequireRole('admin')` on a method ask for both roles. A method cannot loosen what its controller demands: move it to another controller instead.

## Look at the request

A guard can read what the route is about, for example who owns the order. [`useRouteParams()`](https://wooks.moost.org/wooks/generic-wooks#userouteparams) gives the route parameters:

```ts
import { HttpError } from '@moostjs/event-http'
import { useRouteParams } from '@wooksjs/event-http'
import { Before, Injectable, Interceptor, TInterceptorPriority } from 'moost'
import { useUser } from './auth'

@Injectable()
export class Orders {
  async ownerOf(id: string) {
    return id === '1' ? 'u1' : 'u2'
  }
}

@Interceptor(TInterceptorPriority.AFTER_GUARD)
export class OwnOrderGuard {
  constructor(private readonly orders: Orders) {}

  @Before()
  async check() {
    const id = String(useRouteParams().get('id'))
    if ((await this.orders.ownerOf(id)) !== useUser().id) {
      throw new HttpError(404, 'No such order')
    }
  }
}
```

As a class, the guard gets its services injected. Put it on a route with `@Intercept(OwnOrderGuard)`.

The guard runs before the parameters of the handler are read and validated. It sees the raw values.

## Protect the whole app, with public routes

A global interceptor runs for every route. Let it skip the routes that carry a mark of your own:

```ts
// src/global-auth.ts
import { extractTransports } from '@moostjs/event-http'
import {
  defineBeforeInterceptor,
  getMoostMate,
  TInterceptorPriority,
  useControllerContext,
} from 'moost'
import { signInWith } from './auth'

interface PublicMark {
  isPublic?: boolean
}

/** Marks a controller or a method that needs no sign-in. */
export const Public = () => getMoostMate<PublicMark, PublicMark>().decorate('isPublic', true)

export const globalAuth = defineBeforeInterceptor(() => {
  const { getMethodMeta, getControllerMeta } = useControllerContext()
  if (getMethodMeta<PublicMark>()?.isPublic || getControllerMeta<PublicMark>()?.isPublic) return
  return signInWith(extractTransports({ bearer: {} }).bearer)
}, TInterceptorPriority.GUARD)
```

```ts
// src/main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'
import { CurrentUser } from './auth'
import type { User } from './auth'
import { globalAuth, Public } from './global-auth'

@Controller()
export class AppController {
  @Public()
  @Get('health')
  health() {
    return 'ok'
  }

  @Get('me')
  me(@CurrentUser() user: User) {
    return user.name
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.applyGlobalInterceptors(globalAuth)
await app.registerControllers(AppController).init()
await http.listen(3000)
```

`/health` answers everybody, `/me` answers `401` without a token. A route that you forget to mark is protected, which is the safe way round.

- `extractTransports` reads the credentials, with the [same declarations](./auth#where-the-credentials-come-from) as `defineAuthGuard`. If there are none, it throws the `401`.
- An unknown address gets `401` too, unless the user is signed in. Then it is a `404`.
- A preflight request of a browser carries no credentials. Answer it before this guard, as shown in [CORS](./headers#cors).
- Global interceptors also run for the other events of the app: WebSocket messages, CLI commands, workflow steps. If you have them, let this guard return early when `current().get(eventTypeKey) !== httpKind.name` (`current` and `eventTypeKey` from `moost`, `httpKind` from `@moostjs/event-http`), and protect those events on their own.
- [Swagger](/swagger/security#global-security) does not see a global guard. Declare it there.

## Next steps

- [Interceptors](/moost/interceptors): priorities and the order of everything
- [Your own decorators](/moost/custom-decorators)
- [Protect Routes](https://aooth.moost.org/moost/arbac-authorize) with Aooth: one permission check for the whole app
