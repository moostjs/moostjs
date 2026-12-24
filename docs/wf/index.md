# Workflows

A workflow is a process made of small steps. It can stop in the middle, wait for a person or another system, and go on later: a checkout, a sign-up, an approval, a password recovery.

You write each step as a method and list the steps in the order they run. Moost runs them, skips or repeats steps by the conditions you give, and hands you the state of a run that waits.

```ts
import { Controller } from 'moost'
import { Step, Workflow, WorkflowParam, WorkflowSchema } from '@moostjs/event-wf'

interface OrderContext {
  total: number
  approved?: boolean
}

@Controller('orders')
export class OrderFlow {
  @Workflow('checkout')
  @WorkflowSchema<OrderContext>([
    { id: 'approve', condition: (order) => order.total > 1000 },
    { break: (order) => order.approved === false }, // refused: end here
    'charge',
  ])
  checkout() {}

  @Step('approve')
  approve(
    @WorkflowParam('context') order: OrderContext,
    @WorkflowParam('input') input?: { approved: boolean },
  ) {
    if (!input) return { inputRequired: 'Is this order approved?' } // wait for an answer
    order.approved = input.approved
  }

  @Step('charge')
  charge(@WorkflowParam('context') order: OrderContext) {
    console.log(`Charging ${order.total}`)
  }
}
```

A small order is charged at once. A large one waits in `approve` until somebody answers, which may be a week later. If the answer is no, the run ends and nothing is charged.

## The words

| Word | Meaning |
|---|---|
| **Step** | One piece of work: a method with `@Step`. |
| **Schema** | The list of steps with their conditions and loops. |
| **Context** | One object with the data of a run. Every step can read and change it. |
| **Input** | The answer a waiting step gets when the run goes on. |
| **State** | What you store while a run waits: the context and the place in the schema. |

## When to use one

Use a workflow when a process waits for answers, when its order depends on data, or when several processes share the same steps.

Do not use one for work that runs from start to end in one go: an ordinary function is simpler. A workflow is also not a job queue:

- Nothing continues a waiting run by itself. Your code, or a request, resumes it.
- The state is handed out only when a run waits. If the process stops while steps are running, that run is lost.

## Install

```bash
npm install @moostjs/event-wf
```

Or start with a project that has it: `npm create moost@latest shop -- --http --wf`.

## Pages

- [Quick Start](./quick-start): an order that waits for an address, from an empty folder.
- [Steps](./steps): read the context and the input, share steps, what a step may return.
- [Schemas](./schemas): conditions, loops, groups, an early end.
- [Pause and resume](./pause-resume): wait for an answer, store the state, go on.
- [Errors and retries](./errors): fail a run, or let a failed step run again.
- [Start from HTTP or the CLI](./http): call a workflow from a route or a command.
- [Forms over HTTP](./forms): a process of several forms on one route.
- [Email links](./email-links): password recovery, invitations, approvals, codes.
- [Store paused state](./state): Redis or a database, expiry, revoking a link.
- [Restrict a trigger](./access): which workflows a route may start or resume.
- [Watch runs](./spies): log and time each step.
- [Testing](./testing): test a workflow with and without HTTP.
- [API](./api) and [Outlets API](./outlets-api): every export.
