# Restrict a Trigger

A [trigger](./forms) starts and resumes workflows for anybody who can call the route. Four lists say which workflows it accepts, and `beforeResume` can refuse a single run.

```ts
this.wf.handleOutlet({
  allow: ['orders/checkout'], // start and resume these, and nothing else
  state: wfState,
  outlets: [createHttpOutlet()],
})
```

## The lists

| Option | Start | Resume |
|---|---|---|
| `allow` | yes | yes |
| `resumeOnly` | no | yes |
| `startOnly` | yes | no |
| `block` | no | no |

- Without `allow` the route accepts **every** workflow of the app. `allow: []` accepts none.
- A workflow in `resumeOnly` or `startOnly` does not have to be in `allow` too. If it is, the stricter list wins. In both of them, it can neither start nor resume.
- `block` wins over all others.
- Write the id of the workflow with its prefix: `orders/checkout`. For a workflow with a parameter, write the pattern: `orders/export/:format`, not `orders/export/csv`.

The lists look at the workflow that would really run, not at the text the client has sent. So another way to write the id does not get around `block`. A token of a workflow that is not accepted answers 403, and it stays valid for the trigger it belongs to. The exact rules are in [Access Control](https://wooks.moost.org/wf/outlets.html#access-control) on the Wooks site.

The lists do not know the user. Put a [guard](/webapp/guards) on the route for that, or use `beforeResume`.

## Start in one place, resume in another

An invitation is started by an administrator and accepted by somebody else. Use two routes:

```ts
@Post('invites')
@Intercept(adminOnly)
invite() {
  return this.wf.handleOutlet({
    allow: [],
    startOnly: ['team/invite'], // starts invitations, accepts none
    state: wfState,
    outlets: [this.emailOutlet],
  })
}

@Post('invites/accept')
accept() {
  return this.wf.handleOutlet({
    allow: [],
    resumeOnly: ['team/invite'], // accepts invitations, starts none
    state: wfState, // the same as above
    outlets: [createHttpOutlet()],
  })
}
```

With `startOnly`, all the data must come with the start: a form on the first route could not be answered there.

If the server starts the run without a request, use [`wf.mint()`](./email-links#send-a-link-from-the-server). It does not check the lists. The trigger that takes the link does.

## Refuse a single run

`beforeResume` sees the waiting state before anything runs. Throw to refuse:

```ts
import { HttpError } from '@moostjs/event-http'

beforeResume: async (state) => {
  const { userId } = state.context as { userId: string }
  if (userId !== currentUserId()) throw new HttpError(403, 'This is not your order')
},
```

The error goes to the client, no step runs, and the token stays valid. Use it to tie a run to a user, so that a stolen token alone is not enough.

- Only read `state`. A change could be stored.
- It is not called at a start, nor for a token that is already dead.
- It sees the state as it was a moment before. A check that must be exact, such as "still one seat free", belongs into the step.
- The second argument has the name of the strategy: `{ strategy }`.

## The errors of a trigger

A trigger refuses with an `HttpError`. The body has a `code` that a client can check:

```json
{
  "message": "Workflow 'account/recovery' is not allowed",
  "code": "WF_FORBIDDEN",
  "params": { "wfid": "account/recovery", "reason": "not-allowed" },
  "statusCode": 403,
  "error": "Forbidden"
}
```

| `code` | Status | Meaning | `params` |
|---|---|---|---|
| `WF_MISSING` | 400 | the request has neither a token nor a workflow id | |
| `WF_INVALID` | 400 | the workflow id is not a string | |
| `WF_FORBIDDEN` | 403 | a list refuses the workflow | `reason`: `not-allowed` or `blocked`; `wfid` at a start |
| `WF_NOT_FOUND` | 404 | no workflow has this id (only if a list is set) | `wfid` |
| `WF_INVALID_TOKEN` | 410 | this is not a token of this trigger | |
| `WF_EXPIRED` | 410 | the token has expired or was used, or the run is finished | |
| `WF_UNKNOWN_OUTLET` | 500 | a step used an outlet that the trigger does not have, or returned a plain `inputRequired` | `outlet` |

At a 410 the client starts again. If no list is set, an unknown id is a 500, and the log says `Unknown schemaId: …`.

The errors go through your [interceptors](/moost/interceptors) and can be [translated by their code](/moost/i18n). The table is exported as `WF_TRIGGER_ERRORS`.

## Next

- [Store paused state](./state): revoke a token, choose where it is stored.
- [Email links](./email-links): invitations and approvals.
- [Guards](/webapp/guards): protect the route itself.
