# Custom Adapters

An adapter brings events of a new kind into Moost: jobs from a queue, messages from a broker, a timetable. Controllers, [dependency injection](/moost/di/), [pipes](/moost/pipes/) and [interceptors](/moost/interceptors) then work for these events as for an HTTP request.

This page builds an adapter for jobs. It needs a decorator for the handlers, the adapter itself, and something that starts the events.

## 1. The decorators

```ts
// jobs.decorators.ts
import { current, getMoostMate, key, Resolve, type TMoostMetadata } from 'moost'

export interface JobHandler {
  queue: string
}

export const jobKey = key<unknown>('jobs.data')

export function OnJob(queue: string): MethodDecorator {
  const mate = getMoostMate<object, TMoostMetadata<JobHandler>>()
  return mate.decorate('handlers', { type: 'JOB', path: queue, queue }, true)
}

export const JobData = () => Resolve(() => current().get(jobKey), 'job')
```

`@OnJob('mail')` adds an entry to the list `handlers` of the method. The `type` says that it belongs to your adapter, so choose a name that no other adapter uses. `@JobData()` is a [resolver](/moost/pipes/#write-a-resolver) that reads the job from the event.

## 2. The adapter

```ts
// jobs.adapter.ts
import { createEventContext, current, defineMoostEventHandler } from 'moost'
import type { Moost, TMoostAdapter, TMoostAdapterOptions } from 'moost'
import { type JobHandler, jobKey } from './jobs.decorators'

export class JobsAdapter implements TMoostAdapter<JobHandler> {
  readonly name = 'jobs'
  private app?: Moost
  private handlers = new Map<string, () => unknown>()

  bindHandler<T extends object>(options: TMoostAdapterOptions<JobHandler, T>) {
    for (const handler of options.handlers) {
      if (handler.type !== 'JOB') continue
      const path = `${options.prefix}/${handler.queue}`.replaceAll(/\/+/g, '/')
      const run = defineMoostEventHandler({
        handlerType: 'JOB',
        loggerTitle: 'jobs',
        targetPath: path,
        controllerPrefix: options.prefix,
        controllerName: options.controllerName,
        controllerMethod: options.method,
        getControllerInstance: options.getInstance,
        getIterceptorHandler: options.getIterceptorHandler,
        resolveArgs: options.resolveArgs,
        throwErrorResponse: true,
      })
      this.handlers.set(path, run)
      options.register(handler, path, [])
      options.logHandler(`(job)${path}`)
    }
  }

  onInit(app: Moost) {
    this.app = app // here you connect to the queue
  }

  async run(path: string, data: unknown) {
    const handler = this.handlers.get(path)
    if (!this.app || !handler) throw new Error(`No handler for ${path}`)
    return createEventContext({ logger: this.app.getLogger('jobs') }, () => {
      current().set(jobKey, data)
      return handler()
    })
  }
}
```

- `bindHandler()` is called for every method that has handlers, also those of other adapters. So check the `type`.
- `defineMoostEventHandler()` returns a function that does everything in the [event lifecycle](/moost/event-lifecycle), from the controller to the error hooks.
- Copy `getIterceptorHandler` as it is: the name really has no `n` after the `I`.
- Call this function inside `createEventContext()`, with a new context for each event.
- With `throwErrorResponse: true`, a job that a guard refuses is an error. Without it, a refusal comes back as a normal result, and your queue would take the job for done.

## 3. Use it

```ts
// main.ts
import { Controller, Moost } from 'moost'
import { JobsAdapter } from './jobs.adapter'
import { JobData, OnJob } from './jobs.decorators'

@Controller('shop')
class MailController {
  @OnJob('mail')
  send(@JobData() job: { to: string }) {
    return `Sent to ${job.to}`
  }
}

const app = new Moost()
const jobs = app.adapter(new JobsAdapter())
app.registerControllers(MailController)
await app.init()

console.log(await jobs.run('/shop/mail', { to: 'ann@example.com' })) // Sent to ann@example.com
```

## Members of an adapter

| `TMoostAdapter` | |
|---|---|
| `name` | a name for messages |
| `bindHandler(options)` | register the handlers of one method; may be `async` |
| `onInit(app)` | all controllers are registered, and the [startup methods](/moost/app-init) have run: start your engine |
| `onReady(app)` | the `onInit()` of **all** adapters is done. If your adapter handles events during `init()`, start here, so that it can use the others |
| `onDispose(app)` | the app [stops](/moost/app-dispose): take no new events, and wait for the running ones. It must also work if nothing was started. All adapters stop at the same time |
| `getProvideRegistry()` | [values](/moost/di/provide-inject) that classes can ask for, such as your queue client |

Only `name` and `bindHandler()` are required. The adapter itself can be injected without any work: `constructor(private jobs: JobsAdapter) {}`.

`bindHandler()` gets:

| `TMoostAdapterOptions` | |
|---|---|
| `handlers` | the entries that decorators have written on this method |
| `prefix` | the path of the controller |
| `method`, `controllerName` | the names of the method and of the class |
| `getInstance`, `getIterceptorHandler`, `resolveArgs` | pass them on to `defineMoostEventHandler()` |
| `fakeInstance` | an object to read metadata from. Do not call its methods |
| `register(handler, path, args)` | tells Moost the final path, for the [list of routes](/moost/controllers#list-all-routes) |
| `logHandler(text)` | writes the line `text → Controller.method()` at the start |

## Options of `defineMoostEventHandler()`

| Option | Meaning |
|---|---|
| `handlerType`, `targetPath`, `loggerTitle` | the kind of event, the full path, the topic of the log. Required |
| `getControllerInstance`, `getIterceptorHandler` | see above. Required |
| `controllerMethod`, `controllerPrefix`, `controllerName`, `resolveArgs` | see above |
| `callControllerMethod(args)` | is called instead of the method of the controller |
| `throwErrorResponse` | `true`: throw when the result is an `Error`. Default `false` |
| `logErrors` | `true`: log every error of the handler, its arguments and its interceptors. Default `false` |
| `manualUnscope` | `true`: keep the `FOR_EVENT` instances until you release them, [see below](#events-that-go-on-after-the-handler) |
| `hooks.init(event)`, `hooks.end(event)` | run before everything else, and after everything else. `event` has `getResponse()`, `reply(value)`, `logger`, `method`, `scopeId` and `unscope()` |

## Events without a handler

To run the interceptors of the app for an event that nobody handles, as HTTP does for a 404:

```ts
import { defineMoostEventHandler, type Moost } from 'moost'

export const notFoundHandler = (app: Moost) =>
  defineMoostEventHandler({
    handlerType: 'JOB',
    loggerTitle: 'jobs',
    targetPath: '',
    getControllerInstance: () => app,
    getIterceptorHandler: () => app.getGlobalInterceptorHandler(),
    callControllerMethod: () => new Error('No such job'),
    throwErrorResponse: true,
  })
```

## Events that go on after the handler

`FOR_EVENT` instances are dropped when the handler has finished. If your event lasts longer, for example because it sends a stream, set `manualUnscope: true` and call `unscope()` when it is over:

```ts
import { type TMoostEventHandlerHookOptions, whenEventScopeRegistered } from 'moost'

declare function onConnectionClosed(fn: () => void): void // of your engine

export const hooks = {
  init({ unscope }: TMoostEventHandlerHookOptions<unknown>) {
    whenEventScopeRegistered(() => onConnectionClosed(unscope))
  },
}
```

The instances are dropped when both have happened: the handler has finished, and `unscope()` was called. `whenEventScopeRegistered()` waits until the first `FOR_EVENT` instance is needed, so other events cost nothing. The connection may be closed already at that moment, so your function must then call `unscope` at once. It must not throw.

## Build on Wooks

If your events need a router with parameters in the path, or [composables](/moost/#composable) of their own, first write a [Wooks adapter](https://wooks.moost.org/wooks/advanced/wooks-adapter), and let your Moost adapter use it. All adapters that Moost brings are made this way.

By default all Wooks apps of a process share one router. Call `claimWooks()` in `onInit()`, and Moost warns when [two apps](/moost/testing#several-apps-in-one-process) mix their handlers in it:

```ts
import { claimWooks, type Moost } from 'moost'

export class QueueAdapter {
  readonly name = 'queue'

  constructor(private wooksApp: { getWooks(): object }, private created: boolean) {}

  onInit(app: Moost) {
    claimWooks(app, this.wooksApp.getWooks(), this.name, { created: this.created })
  }
}
```

Set `created: true` if your adapter made the Wooks app itself. If the user passed one in, sharing it is on purpose, and there is no warning.

## Publish an adapter

Give the class a name that does not depend on the installed copy:

```ts
import { MOOST_ADAPTER_BRAND } from 'moost'

export class JobsAdapter {
  static readonly [MOOST_ADAPTER_BRAND] = 'my-jobs/JobsAdapter'
}
```

[`instantiate(JobsAdapter)`](/moost/controller-context#create-an-instance-in-code) then finds the adapter of the app also if the app uses a subclass, or if your package is loaded twice. In the second case it logs a warning.

## Next steps

- [Event lifecycle](/moost/event-lifecycle)
- [Custom decorators](/moost/custom-decorators)
- [Wooks: event context](https://wooks.moost.org/wooks/advanced/wooks-context)
