# Rights and Errors of Tools

A tool can do what a route can do, so it needs the same protection. The checks run in this order:

1. The HTTP request: global interceptors, or the guards of [the route](./#the-route).
2. `visible`: whether the user has the tool at all.
3. `scope`: whether the connection has the right.
4. The call: interceptors of the app, the controller and the method.

[Aooth](https://aooth.moost.org/moost/mcp-tools) has all of this ready: the sign-in of assistants over OAuth, a guard, limits, scopes and permissions for tools. The rest of this page shows how to build it yourself.

The examples use `useUser()` and `tokenGuard` from the [authentication page](/webapp/auth#_1-check-the-token-remember-the-user).

## Sign in

Refuse a request without a login before any tool runs. A global guard covers the route with `@Mcp()` too:

```ts
app.applyGlobalInterceptors(tokenGuard)
```

If only the tools need a login, put `@Authenticate(tokenGuard)` on [the method with `@Mcp()`](./#the-route).

## Guard a tool

A guard on the method or on the controller works as on a route, for example [`@RequireRole()`](/webapp/guards#require-a-role):

```ts
@RequireRole('admin')
@McpTool('delete_animal', { destructive: true })
delete(@McpInput() input: AnimalId) {}
```

The assistant sees the tool, and reads the message of the guard when the user may not call it.

To leave the tool out of the list, use `visible`. It runs in the HTTP request, for the list and before each call:

```ts
@McpTool('delete_animal', { visible: () => useUser().roles.includes('admin') })
```

A call of a hidden tool is answered as if there were no such tool. If `visible` throws, the tool is hidden.

## OAuth scopes

A token of an assistant often has only some rights, its scopes. Name the scope that a tool needs:

```ts
@McpTool('save_animal', { scope: 'animals:write' })
```

The adapter asks your function before the call. When the scope is missing, answer with 403 and its name. The assistant then asks its user for this right and tries again:

```ts
import { HttpError } from '@moostjs/event-http'
import { useResponse } from '@wooksjs/event-http'

new MoostMcp({
  name: 'Vet practice',
  jsonSchema: buildJsonSchema,
  requireScope: (scope) => {
    if (useUser().scopes.includes(scope)) return
    useResponse().setHeader(
      'www-authenticate',
      `Bearer error="insufficient_scope", scope="${scope}"`,
    )
    throw new HttpError(403)
  },
})
```

A tool with a `scope` in an app without `requireScope` stops the start of the app, so the check cannot be forgotten.

## What the assistant reads

| What happens | The assistant reads |
|---|---|
| The input does not fit the model | a line `path: message` for each field |
| `McpToolError` | its code, message and data |
| `HttpError` with a status below 500 | its message, with the code if it has one |
| Any other error | `Internal error`. The error is in the log |

An error for the assistant says what to do next:

```ts
import { McpToolError } from '@moostjs/event-mcp'

throw new McpToolError('The day is full', { code: 'DAY_FULL', data: { next: '2027-01-04' } })
```

For error classes of your own, give the adapter `errorText`:

```ts
new MoostMcp({
  name: 'Vet practice',
  errorText: (error) => (error instanceof NameTakenError ? 'This name is taken' : undefined),
})
```

A text from `errorText` means that you have dealt with the error: it is not written to the log. Do that yourself if you need it. The error for a result that does not fit its model has the name `McpResultError`, and its message holds no data.

An error that you did not expect is in the log as a whole, as in an HTTP handler. Its message can quote data, for example that of `JSON.parse()`. If your log must not hold any, write the line yourself:

```ts
new MoostMcp({
  name: 'Vet practice',
  logError: (error, message) => {
    // Uncaught error in the tool "save_animal": TypeError
    logger.error(`${message}: ${error instanceof Error ? error.name : 'no Error'}`)
  },
})
```

`logError` is called for tools, prompts and their `visible`. An error in a guard or in `requireScope` belongs to the HTTP request: it is logged there like that of any route.

An [error interceptor](/moost/interceptor-hooks) works too. Let it reply with an `McpToolError` or an `HttpError`.
