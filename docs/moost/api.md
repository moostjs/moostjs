# Moost API

What the package `moost` exports. How to use it is explained on the linked pages. The packages of the adapters have their own references: [HTTP](/webapp/api), [WebSocket](/wsapp/api), [workflows](/wf/api), [CLI](/cliapp/api).

## `Moost`

```ts
import { Moost } from 'moost'

const app = new Moost({ globalPrefix: 'api' })
```

### Options

| Option | Default | Meaning |
|---|---|---|
| `globalPrefix` | none | comes [before the path of every controller](/moost/controllers#set-a-prefix-for-the-whole-app) |
| `logger` | console, level 4 | the [logger of the app](/moost/logging#change-the-level-or-the-output). Adapters have their own |
| `diagnostics.paramTypes` | `'error'`, with `NODE_ENV=production` `'warn'` | constructor arguments of controllers with an [unusable type](/moost/di/#error-messages): `'error'` stops `init()`, `'warn'` logs them, `'off'` does not check |
| `diagnostics.inheritance` | `'warn'` | subclasses that [lose routes or services](/moost/subclassing#turn-the-warnings-off): `'warn'` or `'off'` |

### Methods

| Method | |
|---|---|
| `adapter(adapter)` | adds an [adapter](/moost/#adapter) and returns it |
| `registerControllers(...controllers)` | adds [controllers](/moost/controllers#register-controllers) |
| `applyGlobalInterceptors(...items)` | adds [interceptors](/moost/interceptors#apply-an-interceptor) for the whole app |
| `applyGlobalPipes(...pipes)` | adds [pipes](/moost/pipes/#apply-a-pipe) for the whole app |
| `setProvideRegistry(registry, options?)` | [provides values](/moost/di/provide-inject#provide-a-value). With `{ override: false }` only as a default |
| `setReplaceRegistry(registry, options?)` | [replaces classes](/moost/di/provide-inject#replace-a-class). Same option |
| `getReplacement(Class)`, `hasReplacement(Class)`, `getReplaceRegistry()` | show [what is replaced](/moost/di/provide-inject#offer-a-default) |
| `init()` | [starts](/moost/app-init) the app. A promise |
| `addInitHook(fn, { priority })` | runs `fn(app)` [at the start](/moost/app-init#from-a-service-or-a-library) |
| `dispose()` | [stops](/moost/app-dispose) the app. A promise |
| `disposeOnSignals(signals?)` | stops the app on [`SIGTERM` and `SIGINT`](/moost/app-dispose#graceful-shutdown) |
| `addDisposeHook(fn, { priority, phase })` | runs `fn(app)` [at the end](/moost/app-dispose#programmatic-hooks-app-adddisposehook) |
| `runDetached(name, fn, { logger })` | runs `fn` [in the background](/moost/background-work) |
| `getLogger(topic?)` | the [logger of the app](/moost/logging#log-without-an-event) |
| `getControllersOverview()` | [all controllers and their handlers](/moost/controllers#list-all-routes) |
| `getGlobalInterceptorHandler()` | the interceptors of the app, for [adapters](/moost/custom-adapters#events-without-a-handler) |

You can extend `Moost` and put handlers and decorators on [your own class](/moost/controllers#nest-controllers).

## Decorators

### Classes

| Decorator | |
|---|---|
| `@Controller(prefix?)` | a [controller](/moost/controllers) |
| `@ImportController(controller, provide?)`, `@ImportController(prefix, controller, provide?)` | [nests](/moost/controllers#nest-controllers) a controller. `controller` is a class, an instance, or a function that returns one of them, also `async` |
| `@Injectable(scope?)` | a class for [dependency injection](/moost/di/): `'SINGLETON'` (default) or `'FOR_EVENT'` |
| `@Interceptor(priority?, scope?)` | an [interceptor class](/moost/interceptors#interceptors-as-classes) |
| `@Provide(token, fn)` | [provides a value](/moost/di/provide-inject#provide-for-one-controller) for a controller and those it imports |
| `@Replace(Class, OtherClass)` | [replaces a class](/moost/di/provide-inject#replace-a-class) in the imported controllers |
| `@Inherit(on?)` | takes over the [decorators of the base class](/moost/subclassing). Also on a method or property. `@Inherit(false)` refuses them |
| `@LoggerTopic(topic)` | the topic for [`@InjectMoostLogger()`](/moost/logging#log-without-an-event) |

### Methods

| Decorator | |
|---|---|
| `@MoostInit({ priority })` | runs [at the start](/moost/app-init) |
| `@MoostDispose({ priority })` | runs [at the end](/moost/app-dispose) |
| `@Before()`, `@After()`, `@OnError()` | the hooks of an [interceptor class](/moost/interceptor-hooks#hooks-in-a-class) |

### Classes, methods and arguments

| Decorator | |
|---|---|
| `@Intercept(interceptor, priority?)` | applies an [interceptor](/moost/interceptors#apply-an-interceptor) to a controller or a handler |
| `@Pipe(pipe, priority?)` | applies a [pipe](/moost/pipes/#apply-a-pipe) to a controller, a handler or an argument |
| `@Id(text)`, `@Label(text)`, `@Description(text)`, `@Value(value)`, `@Optional()`, `@Required()` | [information for others](/moost/custom-decorators#ready-made-decorators) |

### Arguments and properties

| Decorator | Gives |
|---|---|
| `@Param(name)`, `@Params()` | [parameters of the path](/moost/pipes/#built-in-resolvers) |
| `@Const(value, label?)`, `@ConstFactory(fn, label?)` | a fixed value, or what `fn` returns |
| `@Resolve(fn, label?)` | what your [resolver](/moost/pipes/#write-a-resolver) returns |
| `@Locale()` | the [language](/moost/i18n#the-language-of-a-request) of the event |
| `@InjectEventLogger(topic?)`, `@InjectMoostLogger(topic?)` | the [logger](/moost/logging) of the event, or of the app |
| `@InjectMoost()` | the [app](/moost/app-init#rules-for-moostinit-methods) |
| `@HandlerPaths(method?, options?)` | the [paths of a handler](/moost/handler-paths) |
| `@Inject(token)` | a [provided value](/moost/di/provide-inject). Only on arguments |
| `@Circular(() => Class)` | a class that [needs this one too](/moost/di/circular). Only on constructor arguments |
| `@InjectFromScope(name)`, `@InjectScopeVars(name?)` | an instance or the variables of a [custom scope](/moost/di/scopes) |
| `@Overtake()`, `@Response()` | the `reply` function and the current answer in an [interceptor class](/moost/interceptor-hooks#hooks-in-a-class). Only on arguments |

## Define pipes, interceptors and decorators

| Function | |
|---|---|
| `defineBeforeInterceptor(fn, priority?)`, `defineAfterInterceptor(fn, priority?)`, `defineErrorInterceptor(fn, priority?)` | an [interceptor](/moost/interceptors#the-three-hooks) with one hook |
| `defineInterceptor({ before, after, error }, priority?)` | an interceptor with several hooks |
| `TInterceptorPriority` | the [order of interceptors](/moost/interceptors#order) |
| `definePipeFn(fn, priority?)` | a [pipe](/moost/pipes/) |
| `TPipePriority` | the [order of pipes](/moost/pipes/#order-of-pipes) |
| `ApplyDecorators(...decorators)` | [several decorators in one](/moost/custom-decorators#combine-decorators) |
| `getMoostMate<Class, Prop, Param>()` | [writes and reads metadata](/moost/custom-decorators#write-and-read-a-setting) |

## Use during an event

| Function | |
|---|---|
| `useControllerContext(ctx?)` | the [controller and the method](/moost/controller-context) of the event. With `ctx`, of another event |
| `getControllerContext(ctx?)` | the same as [a plain object](/moost/controller-context#read-it-cheaply), or `undefined` |
| `withControllerContext(instance, method, fn, options?)` | [runs code as another controller](/moost/controller-context#run-code-as-another-controller) |
| `forkEventContext({ parent, isolate })` | a [copy of the event](/moost/controller-context#run-code-as-another-controller) for `run()` |
| `useHandlerPaths(method?, options?)` | the [paths of a handler](/moost/handler-paths). A promise |
| `useOvertake()`, `useInterceptResult()`, `useInterceptOriginal()` | the [values of an interceptor](/moost/interceptor-hooks#composables) |
| `useLogger(topic?)` | the [logger](/moost/logging) |
| `useLocale()` | reads and sets the [language](/moost/i18n#the-language-of-a-request) |

`current()`, `key()`, `cached()`, `run()`, `createEventContext()` and `eventTypeKey` come from Wooks, see [Event context](https://wooks.moost.org/wooks/advanced/wooks-context). In [background work](/moost/background-work), `current().get(eventTypeKey)` is `'DETACHED'`, the name of `detachedKind`.

## Dependency injection

| Function | |
|---|---|
| `createProvideRegistry(...[token, fn])` | entries for [`setProvideRegistry()`](/moost/di/provide-inject#provide-a-value) |
| `createReplaceRegistry(...[Class, OtherClass])` | entries for [`setReplaceRegistry()`](/moost/di/provide-inject#replace-a-class) |
| `getClassKey(Class)` | the key of a class in these registries |
| `defineInfactScope(name, variables)`, `getInfactScopeVars(name)` | create and read a [custom scope](/moost/di/scopes) |
| `setInfactLoggingOptions({ newInstance, warn, error })` | what is [logged about instances](/moost/logging#messages-of-moost) |
| `getMoostInfact()` | the container itself, from [`@prostojs/infact`](https://github.com/prostojs/infact) |

## Translation

| Function | |
|---|---|
| `setTranslator(translations, { locales, pathPrefix, scope })` | sets the [translations](/moost/i18n) of the process |
| `getTranslator()`, `getTranslatorLocales()` | the current function, and its languages |
| `useTranslate()` | gives [`t(id, params?, fallback?)`](/moost/i18n#translate-in-your-code) |
| `useTranslation()` | the [translation of the event](/moost/i18n-templates#keep-translated-results), with `messages()` |
| `registerMessages(messages)` | adds [English texts by code](/moost/i18n-templates#give-the-messages-to-a-client) |
| `translateErrorBody(body, ctx?)` | translates the [body of an error](/moost/i18n#the-language-of-a-request) |
| `formatMessage(template, params)` | fills in the values |

## Logger

| Export | |
|---|---|
| `createLogger(options?)` | a [logger](/moost/logging#options-of-createlogger) |
| `loggerConsoleTransport` | writes to the console with colours |
| `ProstoLogger` | the class of these loggers |

## Paths and routers

| Function | |
|---|---|
| `getHandlerPaths(app, Controller, method, { type, predicate })` | the [paths of a handler](/moost/handler-paths) |
| `clearGlobalWooks()` | the next adapter gets [a router of its own](/moost/testing#several-apps-in-one-process) |
| `getGlobalWooks()` | the shared router |

## For adapters

| Export | |
|---|---|
| `defineMoostEventHandler(options)` | runs the [whole lifecycle](/moost/custom-adapters#options-of-definemoosteventhandler) of an event |
| `claimWooks(app, wooks, name, { created })` | warns when [two apps share a router](/moost/custom-adapters#build-on-wooks) |
| `whenEventScopeRegistered(fn)` | waits for the [first `FOR_EVENT` instance](/moost/custom-adapters#events-that-go-on-after-the-handler) |
| `MOOST_ADAPTER_BRAND` | a [fixed name](/moost/custom-adapters#publish-an-adapter) for your adapter class |
| `disposeInstances(instances, { logger, onError })` | runs the `@MoostDispose()` methods of these instances. With `onError: 'throw'` it rejects at the end, with `'warn'` (default) it only logs |
| `ContextInjector`, `getContextInjector()`, `replaceContextInjector()`, `resetContextInjector()` | the hook for [tracing](https://wooks.moost.org/wooks/advanced/wooks-adapter#observability-contextinjector) |

## Types

| Types | For |
|---|---|
| `TMoostOptions`, `TControllersGroup`, `TRegistryMergeOptions`, `TRunDetachedOptions` | the methods of `Moost` |
| `TControllerOverview` | `getControllersOverview()` |
| `TInterceptorDef`, `TInterceptorBeforeFn`, `TInterceptorAfterFn`, `TInterceptorErrorFn`, `TInterceptorData`, `TOvertakeFn` | interceptors |
| `TPipeFn`, `TPipeMetas`, `TPipeData` | pipes |
| `TMoostMetadata`, `TMoostParamsMetadata`, `TMoostHandler`, `TInjectableScope`, `Mate`, `TMateParamMeta` | metadata |
| `TProvideRegistry`, `TClassConstructor` | dependency injection |
| `TControllerContext`, `TForkEventContextOptions`, `TWithControllerContextOptions`, `TIsolatedSlot`, `EventContext`, `EventContextOptions`, `Key`, `Cached` | the event |
| `TGetHandlerPathsOptions` | handler paths |
| `TTranslate`, `TTranslateContext`, `TTranslation`, `TTranslations`, `TTranslatorOptions`, `TLocaleInput` | translation |
| `Logger`, `TConsoleBase` | loggers: of the event, and the smallest one you can pass in |
| `TMoostAdapter`, `TMoostAdapterOptions`, `TMoostEventHandlerOptions`, `TMoostEventHandlerHookOptions`, `TClaimWooksOptions`, `TContextInjectorHook`, `TDisposeOptions`, `TDisposeResult`, `TDisposeError` | adapters |
