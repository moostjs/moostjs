# Authentication

An authentication guard takes the credentials out of the request, checks them, and remembers who the user is. Your handlers and services then ask for the user.

This page builds that in three steps. You need the finished thing instead, with sign-in, sessions, passwords, second factor, roles? [Aooth](https://aooth.moost.org/moost/) brings its own [guard](https://aooth.moost.org/moost/auth-guard) for all of that, and you do not need this page.

## 1. Check the token, remember the user

```ts
// src/auth.ts
import { defineAuthGuard, HttpError } from '@moostjs/event-http'
import { current, key, Resolve } from 'moost'

export interface User {
  id: string
  name: string
  roles: string[]
}

// Replace this with your own check: a session in the database, a JWT library, …
const tokens: Record<string, User> = {
  'token-ann': { id: 'u1', name: 'Ann', roles: ['admin'] },
  'token-bob': { id: 'u2', name: 'Bob', roles: ['editor'] },
}
async function findUser(token: string): Promise<User | undefined> {
  return tokens[token]
}

// A place in the current request that holds the user
const userKey = key<User>('app.user')

export async function signInWith(token: string) {
  const user = await findUser(token)
  if (!user) throw new HttpError(401, 'Invalid token')
  current().set(userKey, user)
}

export const tokenGuard = defineAuthGuard({ bearer: {} }, ({ bearer }) => signInWith(bearer))

/** The signed-in user. For handlers, services and other guards. */
export function useUser(): User {
  const request = current()
  if (!request.has(userKey)) throw new HttpError(401, 'Not signed in')
  return request.get(userKey)
}

/** The same as a parameter of a handler. */
export const CurrentUser = () => Resolve(() => useUser(), 'user')
```

`current()` is the request that is being handled. Each request has its own values, so two users at the same time do not mix. `key<User>('app.user')` is the typed name of one such value. More about them: [Keep a value that changes](https://wooks.moost.org/wooks/custom-composables#keep-a-value-that-changes) in the Wooks docs.

## 2. Protect routes

`@Authenticate` on a controller protects all of its routes. On a single method, it protects only that one.

```ts
// src/orders.controller.ts
import { Authenticate, Get } from '@moostjs/event-http'
import { Controller } from 'moost'
import { CurrentUser, tokenGuard } from './auth'
import type { User } from './auth'
import { OrdersService } from './orders.service'

@Authenticate(tokenGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get('')
  list() {
    return this.orders.listMine()
  }

  @Get('owner')
  owner(@CurrentUser() user: User) {
    return { id: user.id, name: user.name }
  }
}
```

## 3. Use the user anywhere

A service does not need the user as an argument. `useUser()` works in everything that the request calls:

```ts
// src/orders.service.ts
import { Injectable } from 'moost'
import { useUser } from './auth'

const orders = [
  { id: 1, product: 'Desk lamp', owner: 'u1' },
  { id: 2, product: 'Chair', owner: 'u2' },
]

@Injectable()
export class OrdersService {
  listMine() {
    const user = useUser()
    return orders.filter((order) => order.owner === user.id)
  }
}
```

Try it:

```bash
curl http://localhost:3000/orders
# 401 {"statusCode":401,"message":"No authentication credentials provided","error":"Unauthorized"}

curl http://localhost:3000/orders -H 'authorization: Bearer wrong'
# 401 {"statusCode":401,"message":"Invalid token","error":"Unauthorized"}

curl http://localhost:3000/orders -H 'authorization: Bearer token-ann'
# 200 [{"id":1,"product":"Desk lamp","owner":"u1"}]

curl http://localhost:3000/orders/owner -H 'authorization: Bearer token-bob'
# 200 {"id":"u2","name":"Bob"}
```

What a user *may* do is the next question: [Guards and roles](./guards). There you also find how to protect the whole app and leave a few routes public.

## Where the credentials come from

The first argument of `defineAuthGuard` says where to look:

| Declare | Reads | Your function gets |
|---|---|---|
| `{ bearer: {} }` | `Authorization: Bearer …` | `bearer`: the token, without `Bearer` |
| `{ basic: {} }` | `Authorization: Basic …` | `basic`: `{ username, password }` |
| `{ cookie: { name: 'session' } }` | that cookie | `cookie`: its value |
| `{ apiKey: { name: 'x-api-key', in: 'header' } }` | that header | `apiKey`: its value |
| `{ apiKey: { name: 'key', in: 'query' } }` | that query parameter | `apiKey`: its value |
| `{ apiKey: { name: 'key', in: 'cookie' } }` | that cookie | `apiKey`: its value |

If none of them is in the request, the answer is `401 No authentication credentials provided`, and your function does not run.

You can declare several. One of them is enough, so each value may be `undefined`:

```ts
import { defineAuthGuard, HttpError } from '@moostjs/event-http'
import { signInWith } from './auth'

export const tokenOrCookieGuard = defineAuthGuard(
  { bearer: {}, cookie: { name: 'session' } },
  ({ bearer, cookie }) => {
    const token = bearer ?? cookie
    if (!token) throw new HttpError(401)
    return signInWith(token)
  },
)
```

::: warning Cookies
A browser sends a cookie by itself, also when another site starts the request. Set session cookies with `httpOnly`, `secure` and `sameSite: 'Lax'` (or `'Strict'`), and change data only in `POST`, `PUT`, `PATCH` and `DELETE` routes.
:::

A guard function returns nothing. If it returns a value, that value is sent as the response and the handler does not run.

## A guard with injected services

When the check needs a service, write the guard as a class:

```ts
import { AuthGuard, HttpError } from '@moostjs/event-http'
import { Inherit, Injectable } from 'moost'

@Injectable()
export class ApiKeys {
  isValid(key: string) {
    return key === 'k1'
  }
}

@Inherit()
@Injectable()
export class ApiKeyGuard extends AuthGuard<{ apiKey: { name: string; in: 'header' } }> {
  static transports = { apiKey: { name: 'x-api-key', in: 'header' } } as const

  constructor(private readonly keys: ApiKeys) {
    super()
  }

  handle({ apiKey }: { apiKey: string }) {
    if (!this.keys.isValid(apiKey)) throw new HttpError(401, 'Unknown API key')
  }
}
```

- Use it the same way: `@Authenticate(ApiKeyGuard)`.
- `static transports` is what the guard reads at runtime. The type argument only gives you the types.
- `@Inherit()` is needed. Without it, the app does not start.

## Several guards on one route

A guard on the controller and one on the method **both** run, and the request must pass both. A method cannot replace the guard of its controller. For another guard on one route, put guards on the methods only.

The same is true for a [base class](/moost/subclassing): with `@Inherit()`, its guards run together with your own.

## In Swagger

[Swagger](/swagger/security) reads the guards and documents them, with a `format` and a `description` if you give them: `{ bearer: { format: 'JWT', description: 'Access token' } }`. If both the controller and the method have a guard, the document says that a request needs both.

## Next steps

- [Guards and roles](./guards)
- [CORS and security headers](./headers)
- [Errors](./errors)
