# Custom Scopes

You need this page rarely. A custom scope lets several instances of the same class live side by side, each with its own settings, for example one database client per region. For the usual scopes `SINGLETON` and `FOR_EVENT`, see [Dependency injection](/moost/di/#scopes).

```ts
// main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, defineInfactScope, Injectable, InjectFromScope, InjectScopeVars, Moost } from 'moost'

defineInfactScope('europe', { url: 'https://eu.example.com' })
defineInfactScope('america', { url: 'https://us.example.com' })

@Injectable()
class StockClient {
  constructor(@InjectScopeVars('url') readonly url: string) {}
}

@Controller('stock')
class StockController {
  constructor(
    @InjectFromScope('europe') private europe: StockClient,
    @InjectFromScope('america') private america: StockClient,
  ) {}

  @Get('')
  sources() {
    return [this.europe.url, this.america.url]
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(StockController)
await app.init()
http.listen(3000)
```

`GET /stock` answers `["https://eu.example.com","https://us.example.com"]`.

1. `defineInfactScope(name, variables)` creates the scope. (Infact is the name of the library that does the dependency injection in Moost.) Call it before `init()`. A scope that is not defined stops `init()` with `The requested scope "europe" isn't registered`.
2. `@InjectFromScope(name)` takes the instance that belongs to the scope. It works on arguments of a constructor and on properties. The scope has one instance of each class, and all who ask for it share it.
3. `@InjectScopeVars('url')` gives the class one variable of its scope. Without a name it gives the whole object.

`getInfactScopeVars('europe')` returns the variables in any other code.

::: warning Only inside the scope
If you ask for `StockClient` without `@InjectFromScope()`, it has no scope and no variables. The creation then stops with `Could not inject "String" argument`. On a property, `@InjectScopeVars()` gives `undefined`.
:::

The scopes are fixed when the app starts. For something that depends on the request, such as the tenant of the user, read it from the event instead: with a [composable](/moost/#composable), or in a [`FOR_EVENT`](/moost/di/#scopes) class.

## Next steps

- [Provide and replace](/moost/di/provide-inject): often simpler for a few instances
- [Dependency injection](/moost/di/)
