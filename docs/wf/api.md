# Workflows API

Everything that `@moostjs/event-wf` exports for writing, starting and watching workflows. The exports for forms, email links and stored state are in the [Outlets API](./outlets-api).

## Decorators

### `@Workflow(path?)`

Marks a method as a workflow. `path` is its id, by default the name of the method, and may have parameters: `'export/:format'`. The prefix of the controller comes before it: `@Controller('orders')` with `@Workflow('checkout')` is started as `orders/checkout`. If the method has a body, it runs before the steps at every start and resume.

### `@WorkflowSchema<T>(schema)`

The steps of the workflow, on the same method. `T` is the type of the context. See [`TWorkflowSchema`](#tworkflowschema-t).

### `@Step(path?)`

Marks a method as a step. `path` is its id, by default the name of the method, and may have parameters: `'notify/:channel'`. The prefix of the controller comes before it.

### `@WorkflowParam(name)`

Gives a parameter or a property a value of the run. On a property, the class needs `@Injectable('FOR_EVENT')`.

| `name` | Type | Value |
|---|---|---|
| `'context'` | `T` | The context of the run. |
| `'input'` | `I \| undefined` | The input of `start()` or `resume()`, for the first step that runs, merged over the `input` in the schema. |
| `'resume'` | `boolean` | `true` while the run is resumed. |
| `'stepId'` | `string \| null` | The id of the step, `null` in the workflow method. |
| `'schemaId'` | `string` | The id of the workflow. It begins with a `/`: compare it through [`normalizeWfId()`](./outlets-api#normalizewfid-id). |
| `'indexes'` | `number[]` | The place in the schema. |
| `'state'` | object | All of it, as [`useWfState()`](#usewfstate) returns it. |

### `@StepTTL(ms)`

How long a run may wait at this step, in milliseconds. Sets `expires` to now plus `ms` each time the step waits. If the step throws a `StepRetriableError` with an `expires` of its own, that one stays.

## `MoostWf<T, IR>`

The adapter. `T` is the type of the context, `IR` the type of `inputRequired`.

```ts
import { MoostWf } from '@moostjs/event-wf'

const wf = app.adapter(new MoostWf())
```

```ts
new MoostWf<T, IR>(opts?: TWooksWfOptions | WooksWf<T, IR>, debug?: boolean)
```

| Option | Default | Meaning |
|---|---|---|
| `strictStepIds` | `false` | `true`: two steps with the same id are an error. `false`: a warning, and the first one wins. |
| `onNotFound` | | A function called when an id fits no workflow. It must return `{ id }`, the id of the workflow to run instead, and have no other effect. |
| `logger` | the logger of Wooks | A logger for the adapter. |
| `eventOptions` | | Options for the event context of a run. |
| `router` | | Options of the [router](https://wooks.moost.org/webapp/routing). |

Instead of options you can pass a `WooksWf` that you have made yourself. `debug: true` logs the errors that steps throw. The types `TWooksWfOptions` and `WooksWf` come from `@wooksjs/event-wf`.

### `start(id, context, opts?)`

Starts a run. Resolves when the run has finished, waits, or stopped with a `StepRetriableError`. Rejects when a step throws another error or no workflow has this id.

```ts
start<I>(id: string, context: T, opts?: { input?: I; … }): Promise<TFlowOutput<T, unknown, IR>>
```

| Option | Meaning |
|---|---|
| `input` | The input for the first step. |
| `eventContext` | The event the run belongs to, usually `current()`. Steps can then [read the request](./http#read-the-request-in-a-step). |
| `strategy` | `{ name }` of the state strategy, for code that stores the state by itself. |
| `spy` | A [spy](./spies) for this run only. |
| `cleanup` | A function called when the run ends or waits. |

A run started inside a step is separate: it has its own context, input, answer and strategy. A run has its own [scope](/moost/di/#how-long-an-event-lasts), also with `eventContext`: `FOR_EVENT` instances are not shared with the request.

### `resume(state, opts?)`

Continues a run from `state`, the `state` of an earlier result. Same options and result as `start()`.

```ts
resume<I>(state, opts?: { input?: I; … }): Promise<TFlowOutput<T, unknown, IR>>
```

### `attachSpy(fn)`, `detachSpy(fn)`

Add and remove a [spy](./spies). `attachSpy()` returns a function that removes it.

```ts
type TWorkflowSpy<T, I, IR> = (
  event: string,
  output: string | undefined | { fn: string | Function; result: boolean },
  flow: { state; finished: boolean; stepId: string; inputRequired?; error?; errorList?; expires?; interrupt? },
  ms?: number,
) => void
```

The type comes from `@wooksjs/event-wf`.

### `resolveSchemaId(id, opts?)`

Returns the registered id of the workflow that `start(id)` would run, or `undefined`.

```ts
await wf.resolveSchemaId('orders/checkout') // '/orders/checkout'
await wf.resolveSchemaId('orders/export/csv') // '/orders/export/:format'
await wf.resolveSchemaId('nothing') // undefined
```

`opts` is `{ eventContext }`, the same as for `start()`. This is also the id in `state.schemaId`. It begins with a `/`. To compare it with an id of your own, pass both through [`normalizeWfId()`](./outlets-api#normalizewfid-id).

### `handleOutlet(config)`, `mint(options)`

See [Outlets API](./outlets-api#wf-handleoutlet-config).

### `getWfApp()`

Returns the `WooksWf` behind the adapter, for the [functions of Wooks](https://wooks.moost.org/wf/).

## Results

### `TFlowOutput<T, I, IR>`

The result of `start()` and `resume()`. It has one of three forms:

| Field | Finished | Waits | Stopped with an error |
|---|---|---|---|
| `finished` | `true` | `false` | `false` |
| `state` | yes | yes | yes |
| `stepId` | yes | yes | yes |
| `inputRequired` | | yes | if the step gave one |
| `error` | | | the original error |
| `errorList` | | | if the step gave one |
| `expires` | | if set | if set |
| `resume(input)` | | yes | |
| `retry(input?)` | | | yes |

- `state` is `{ schemaId, context, indexes }`, and `flowParams` if the workflow has parameters. `indexes` is empty at the end. Store it whole.
- `stepId` is the last step that ran, with its full id.
- `expires` is a time in milliseconds.
- `resume()` and `retry()` do the same as `wf.resume(result.state, { input })`. They work only as long as you have the object: they are not part of `state`.

To find out in code which one you have, check `finished`, then `error`. To call `resume()`, check `if (result.resume)`.

### `StepRetriableError`

Throw it in a step to [stop the run and try again later](./errors#stop-and-try-again-later).

```ts
new StepRetriableError(
  originalError: Error,
  errorList?: unknown, // details for the caller
  inputRequired?: IR, // what the next try needs
  expires?: number, // a time in milliseconds
)
```

## Schema

### `TWorkflowSchema<T>`

An array of these items. A condition is a function `(ctx: T) => boolean | Promise<boolean>` or a [string](./schemas#conditions-as-strings).

| Item | Meaning |
|---|---|
| `'id'` | Run the step. |
| `{ id, condition?, input? }` | Run the step, under a condition, with an input. |
| `{ steps, condition? }` | A group of items, under a condition. |
| `{ steps, while, condition?, maxRounds? }` | Repeat the group while the condition holds. `maxRounds`: rounds without a pause before the run fails, by default 10,000. |
| `{ break }` | Leave the list of steps this item stands in, if the condition holds. |
| `{ continue }` | Skip the rest of this list. A loop goes on with its next round. |

An id without a leading `/` gets the prefix of the workflow's controller. See [Step ids](./steps#step-ids-and-the-controller-prefix).

## Composables

### `useWfState()`

The current run, for functions and [interceptors](/moost/interceptors) that have no `@WorkflowParam`.

```ts
import { useWfState } from '@moostjs/event-wf'

const run = useWfState()
run.ctx<OrderContext>() // the context
run.input<AddressInput>() // the input, or undefined
run.stepId() // the id of the step, or null
run.indexes() // the place in the schema
run.flowParams<{ format: string }>() // the parameters of the workflow
run.schemaId // the id of the workflow: '/orders/checkout'
run.resume // true while the run is resumed
```

### `wfKind`

The [event kind](https://wooks.moost.org/wooks/advanced/wooks-adapter) of workflow runs, for code that must know which kind of event it runs in.
