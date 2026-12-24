# Provide and Replace

Moost creates a class by itself when it finds it in a constructor. You step in for two reasons: to **provide** a value that Moost cannot create, such as settings or a database client, and to **replace** one class by another, for example in tests.

## Provide a value

```ts
// main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, createProvideRegistry, Inject, Moost } from 'moost'

class Database {
  constructor(readonly url: string) {}
}

interface ShopSettings {
  currency: string
}

@Controller('info')
class InfoController {
  constructor(
    private db: Database,
    @Inject('settings') private settings: ShopSettings,
  ) {}

  @Get('')
  info() {
    return { db: this.db.url, currency: this.settings.currency }
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.setProvideRegistry(
  createProvideRegistry(
    [Database, () => new Database('postgres://localhost/shop')],
    ['settings', () => ({ currency: 'EUR' })],
  ),
)
app.registerControllers(InfoController)
await app.init()
http.listen(3000)
```

Each entry has a token and a function that makes the value. The token is a class or a string.

- **A class** is found by the type of the argument. It needs no `@Injectable()`, because your function creates it.
- **A string** needs `@Inject('settings')` on the argument. Use it for interfaces, plain values, and several instances of one class.
- The function runs once, when somebody asks for the value for the first time. All get the same value. It may be `async`.
- A value nobody provides stops the creation with `Could not inject "settings" argument`, unless the argument has [`@Optional()`](/moost/di/#optional-dependencies).

::: warning Call it before `init()`
Controllers read the entries during `init()`. If you add some later, the controllers do not see them, and Moost logs a warning. The same goes for `setReplaceRegistry()`.
:::

`@Inject()` works on the arguments of a constructor, of a handler and of a [`@MoostInit()`](/moost/app-init) method. It does not work on a property.

## Provide for one controller

`@Provide()` on a controller is for this controller, the controllers it [imports](/moost/controllers#nest-controllers), and what they ask for. It wins over an entry of the app.

```ts
import { Get } from '@moostjs/event-http'
import { Controller, Inject, Provide } from 'moost'

class Database {
  constructor(readonly url: string) {}
}

@Provide('orders-db', () => new Database('postgres://localhost/orders'))
@Provide('reports-db', () => new Database('postgres://localhost/reports'))
@Controller('reports')
export class ReportsController {
  constructor(
    @Inject('orders-db') private orders: Database,
    @Inject('reports-db') private reports: Database,
  ) {}

  @Get('')
  sources() {
    return [this.orders.url, this.reports.url]
  }
}
```

Controllers next to it do not see these values. Provide a shared value on the app, or on a controller that imports both.

::: warning A singleton keeps the first value
A singleton service exists once. When two controllers provide a different value for the same token, a service that both use gets the value of the controller that was created first, and keeps it. No error tells you.

Different values for a service work only if the service has the scope `FOR_EVENT`. Never separate tenants with `@Provide()` and a singleton.
:::

`@ImportController()` takes entries for one import. Here one class serves two shops. It must be `FOR_EVENT`, for the reason above:

```ts
import { Get } from '@moostjs/event-http'
import { Controller, createProvideRegistry, ImportController, Inject, Injectable, Moost } from 'moost'

@Injectable('FOR_EVENT')
@Controller('shop')
class ShopController {
  constructor(@Inject('shop-name') private name: string) {}

  @Get('')
  show() {
    return `Welcome to ${this.name}`
  }
}

@ImportController('books', ShopController, createProvideRegistry(['shop-name', () => 'Books']))
@ImportController('music', ShopController, createProvideRegistry(['shop-name', () => 'Music']))
class Server extends Moost {}
```

`GET /books` answers `Welcome to Books`, and `GET /music` answers `Welcome to Music`.

## Replace a class

With `setReplaceRegistry()`, everybody who asks for the first class gets the second one:

```ts
import { createReplaceRegistry, Injectable, Moost } from 'moost'

@Injectable()
class Mailer {
  async send(to: string, text: string) {
    // sends an email
  }
}

@Injectable()
class TestMailer extends Mailer {
  sent: string[] = []

  async send(to: string) {
    this.sent.push(to)
  }
}

const app = new Moost()
app.setReplaceRegistry(createReplaceRegistry([Mailer, TestMailer]))
```

The new class needs its own `@Injectable()`. Replacements do not chain: if you also replace `TestMailer`, those who ask for `Mailer` still get `TestMailer`.

This is the usual way to replace a service in a test. [Testing](/moost/testing#replace-a-service) shows a whole one.

To replace a class only in some controllers, put `@Replace()` on the controller that imports them:

```ts
import { Controller, ImportController, Injectable, Replace } from 'moost'

@Injectable()
class Mailer {}

@Injectable()
class SilentMailer extends Mailer {}

@Controller('newsletter')
class NewsletterController {
  constructor(private mailer: Mailer) {} // gets SilentMailer
}

@Replace(Mailer, SilentMailer)
@ImportController(NewsletterController)
@Controller('preview')
class PreviewController {
  constructor(private mailer: Mailer) {} // still gets Mailer
}
```

`@Replace()` on a controller reaches only the controllers it imports directly: not itself, and not the imports of its imports. On a class that extends `Moost` it applies to the whole app. A singleton service that exists already is not created again: it keeps the class it got first.

## Offer a default

A library or a shared preset can suggest a class, and the app can still choose another one:

```ts
import { createReplaceRegistry, Injectable, Moost } from 'moost'

@Injectable()
class Mailer {}

@Injectable()
class ConsoleMailer extends Mailer {}

export function addMailDefaults(app: Moost) {
  app.setReplaceRegistry(createReplaceRegistry([Mailer, ConsoleMailer]), { override: false })
}
```

With `override: false` the entry counts only if the app sets none for this class, no matter which call comes first. `setProvideRegistry()` has the same option.

To see what applies, before or after `init()`:

| Method | Returns |
|---|---|
| `app.getReplacement(Mailer)` | the class used instead, or `undefined` |
| `app.hasReplacement(Mailer)` | `true` or `false` |
| `app.getReplaceRegistry()` | a copy of all entries. The keys are what [`getClassKey(Mailer)`](/moost/api#dependency-injection) returns |

They tell what applies to the whole app. `@Replace()` on a controller is not included.

::: tip A class is its own token
Two classes with the same content are two different tokens. If you use an empty class as a token (`export class OrdersDb {}`), export it from one file and import it everywhere.
:::

## Next steps

- [Testing](/moost/testing): replace services in tests
- [Custom scopes](/moost/di/scopes): several long-lived instances of one class
- [Shutdown](/moost/app-dispose): close a client when the app stops
