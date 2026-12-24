# Watch Runs

A spy is a function that Moost calls at each event of a run: a step is done, a condition was checked, a run stops. Use it to log, to measure time or to keep a record.

```ts
import { MoostWf } from '@moostjs/event-wf'

const wf = new MoostWf()

const stop = wf.attachSpy((event, output, flow, ms) => {
  if (event === 'step') console.log(`${flow.stepId} took ${ms} ms`)
  if (event === 'error') console.log(`${flow.stepId} failed: ${output}`)
})

// later, when you no longer need it
stop()
```

A spy sees all runs of this `MoostWf`. `wf.detachSpy(fn)` removes it too.

## The arguments

| Argument | What it is |
|---|---|
| `event` | The name of the event, see below. |
| `output` | Depends on the event: an id, an error message, or `{ fn, result }` for a condition. |
| `flow` | The run at this moment: `state` (with `schemaId` and `context`), `stepId`, `finished`, and `inputRequired`, `error`, `errorList`, `expires` if they are set. |
| `ms` | How long the step or the condition took. Only for `step` and the `eval-…` events. |

## The events

| Event | When | `output` |
|---|---|---|
| `workflow-start` | `start()` begins | workflow id |
| `workflow-end` | the run finished | workflow id |
| `workflow-interrupt` | the run waits, or a step threw `StepRetriableError` | workflow id |
| `resume-start`, `resume-end`, `resume-interrupt` | the same for `resume()` | workflow id |
| `step` | a step returned, also when it asks for input | step id |
| `error` | a step or a condition threw an ordinary error, and the run fails | error message |
| `eval-condition-fn` | a `condition` was checked | `{ fn, result }` |
| `eval-while-cond` | a `while` was checked | `{ fn, result }` |
| `eval-break-fn`, `eval-continue-fn` | a `break` or `continue` was checked | `{ fn, result }` |
| `subflow-start`, `subflow-end`, `subflow-interrupt` | a group of `steps` begins, ends or stops | empty string |

What is easy to miss:

- **A step that throws has no `step` event.** An ordinary error gives `error`. A `StepRetriableError` gives only `workflow-interrupt` or `resume-interrupt`, with `flow.error` set.
- **`error` comes once per level.** An error in a step inside one group is reported twice: by the group and by the workflow.
- **A resumed run has its own events.** If you count waiting runs by `workflow-interrupt` alone, you miss those that wait a second time.

## Keep a record

```ts
const log: unknown[] = []
const failedOrWaiting = new Set(['workflow-interrupt', 'resume-interrupt', 'error'])

wf.attachSpy((event, output, flow) => {
  if (event === 'step' || failedOrWaiting.has(event)) {
    const error = event === 'error' ? output : flow.error?.message
    log.push({ event, step: flow.stepId, error, at: Date.now() })
  }
})
```

A spy is called in the middle of the run, and the run goes on when it returns. So keep it short. The run does not wait for a promise: writes to a database may still be open when the run is over. If a spy throws, the error is logged and the run goes on. An `async` spy has to catch its own errors.

`flow.state.context` is the real context, not a copy. Do not change it, and do not log it whole if it holds personal data.

For traces and metrics, use [OpenTelemetry](/otel/).
