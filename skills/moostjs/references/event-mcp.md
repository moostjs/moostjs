# @moostjs/event-mcp

Methods of controllers as tools and prompts for AI assistants (Model Context Protocol), served by the HTTP adapter. The wire protocol comes from the peer `@modelcontextprotocol/server` (2.x); the Wooks layer is `@wooksjs/event-mcp`.

`npm i @moostjs/event-mcp @moostjs/event-http @modelcontextprotocol/server`

```ts
import { dropNullsPipe, validatorPipe } from '@atscript/moost-validator'
import { buildJsonSchema } from '@atscript/typescript/utils'
import { Authenticate, MoostHttp } from '@moostjs/event-http'
import { Mcp, McpInput, McpTool, MoostMcp } from '@moostjs/event-mcp'
import { Controller, Moost } from 'moost'
import { FindAnimals } from './find-animals.as' // never `import type`

@Controller()
class AssistantsController {
  @Mcp() // the route /mcp, for all HTTP methods
  @Authenticate(tokenGuard) // else open, unless the app has a global guard
  mcp() {}
}

@Controller()
class AnimalTools {
  constructor(private animals: AnimalsService) {}

  @McpTool('find_animals', { readOnly: true, output: AnimalList })
  find(@McpInput() input: FindAnimals) {
    return { animals: this.animals.find(input.name) }
  }
}

const app = new Moost()
app.adapter(new MoostHttp()).listen(3000)
app.adapter(new MoostMcp({ name: 'Vet practice', jsonSchema: buildJsonSchema }))
app.applyGlobalPipes(dropNullsPipe(), validatorPipe())
app.registerControllers(AssistantsController, AnimalTools)
await app.init()
```

## API

| Symbol | Use |
|---|---|
| `new MoostMcp({ name, jsonSchema?, version?, instructions?, allowedOrigins?, requireScope?, openWorld?, errorText?, logError?, logger? })` | `jsonSchema`: pass `buildJsonSchema`. `allowedOrigins`: web pages that may call; `'*'` = all, only when each call needs an `Authorization` token, never with cookies |
| `@Mcp(path?)` | the method answers the route with the tools and prompts. Contains `@All(path)`: do not add a route decorator; default path = method name. Prefixes, guards, limits as on any route. The method may be empty; its code runs first, a value it returns is the answer |
| `mcp.handle()` | what `@Mcp()` calls; inject `MoostMcp` to call it in code of your own |
| `@McpTool(name?, { title?, description?, readOnly?, destructive?, idempotent?, openWorld?, output?, scope?, visible?, _meta? })` | name defaults to the method name; `@McpTool({...})` works too |
| `@McpPrompt(name?, { title?, description?, visible? })` | the method returns a string: a ready-made text that a person picks in the client (a slash command in Claude Code). No input. Name, title, description default to the method name, `@Label()`, `@Description()` |
| `mcp.getMcpApp().prompt(name, { title?, description?, visible? }, () => text)` | after `app.init()`, for prompts whose names are known only at start. Moost interceptors run for the request, not for such a prompt |
| `@McpInput()` | the whole input; the parameter type is the `.as` model. No parameter = a tool without input |
| `useMcpCall()` | `{ tool, prompt?, input, clientInfo?, signal, progress(done, total?, message?) }`. In a prompt: `prompt` = its name, `tool` = `''` |
| `McpToolError(message, { code?, data? })`, `mcpResult({ content })` | error for the assistant; a result sent as is (images, links) |

Title and description: option > `@Label()` / `@Description()` of the method > `@meta.label` / `@meta.description` of the input model.

## Rules & Gotchas

| # | Rule |
|---|---|
| 1 | Do not write a JSON Schema or a zod schema: the `.as` model is the schema. |
| 2 | The input is checked by `validatorPipe()` only. Without the pipe it is unchecked. The assistant reads `path: message` lines. |
| 3 | `output: Model` checks the result as JSON: undeclared fields are left out, a mismatch is logged and the assistant reads `Internal error`. Without `output` everything returned is sent. |
| 4 | A call is an event of kind `'mcp'`, child of the HTTP request: `FOR_EVENT` scopes are per call, `useAuthorization()`, `@Header()` read the request. `@Body()` is the protocol message, not the input. |
| 5 | Global interceptors run twice: for the request (`eventTypeKey` = `'http'`) and for each call (`'mcp'`). |
| 6 | Sign-in: a global guard, or `@Authenticate()` on the method with `@Mcp()`; without both the tools are open to everybody. Refusing there gives 401; a guard on the tool gives a text to the assistant. Put `@BodySizeLimit(200_000)` beside `@Mcp()` when no tool takes a file (default 10 MB). |
| 7 | `visible: () => boolean` runs in the HTTP request, for the list and before a call. It has no controller instance: use composables. |
| 8 | `scope: 'x'` calls `requireScope('x', tool)` before the call. Throw `HttpError(403)` with `WWW-Authenticate: Bearer error="insufficient_scope", scope="x"`. |
| 9 | `HttpError` below 500 and `McpToolError` reach the assistant, any other error is logged and read as `Internal error`. `errorText(error)` maps own classes; an error with such a text is not logged. Logged errors are whole and can quote data: `logError(error, message)` writes the line instead. |
| 10 | The start fails for: no `MoostHttp`, an input or output that is no object model, `scope` without `requireScope`, two tools or two prompts of one name. A tool and a prompt may share one. |
| 11 | `readOnly`, `destructive`, ... are hints, no protection. Without them clients assume: writes, destructive, open world. `readOnly: true` makes `destructive` and `idempotent` meaningless. `new MoostMcp({ openWorld: false })` = default for all tools. |
| 12 | A prompt runs like a call: event kind `'mcp'`, guards, interceptors, `FOR_EVENT`. An error answers the request as a JSON-RPC error, with the texts of rule 9. A result that is no string is logged and read as `Internal error`. |
| 13 | Assistants see optional fields as "may be left out", never "or null" (`null` only where the model names it). Some send `null` anyway: `dropNullsPipe()` of `@atscript/moost-validator` removes it from `@McpInput()`. |
| 14 | A tool that lists needs `limit` (with a maximum) and `skip` in its input, and returns `{ rows, total }`. A whole table breaks at some size: assistants close the connection after a few MB. |
| 15 | Handler type (`getHandlerPaths`, controllers overview): `'MCP'` for a tool, `'MCP_PROMPT'` for a prompt. `useControllerContext().getRoute()` and traces: `find_animals`, `prompt:plan_check_up`. |

## See also

- Validation pipe and models: [pipes.md](pipes.md)
- Guards: [http-auth.md](http-auth.md), [interceptors.md](interceptors.md)
- Docs: https://moost.org/mcp/
