# @moostjs/event-mcp

Methods of controllers as tools for AI assistants (Model Context Protocol), served by the HTTP adapter. The wire protocol comes from the peer `@modelcontextprotocol/server` (2.x); the Wooks layer is `@wooksjs/event-mcp`.

`npm i @moostjs/event-mcp @moostjs/event-http @modelcontextprotocol/server`

```ts
import { validatorPipe } from '@atscript/moost-validator'
import { buildJsonSchema } from '@atscript/typescript/utils'
import { MoostHttp } from '@moostjs/event-http'
import { McpInput, McpTool, MoostMcp } from '@moostjs/event-mcp'
import { Controller, Moost } from 'moost'
import { FindAnimals } from './find-animals.as' // never `import type`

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
app.adapter(new MoostMcp({ name: 'Vet practice', path: '/mcp', jsonSchema: buildJsonSchema }))
app.applyGlobalPipes(validatorPipe())
app.registerControllers(AnimalTools)
await app.init()
```

## API

| Symbol | Use |
|---|---|
| `new MoostMcp({ name, path?, jsonSchema?, version?, instructions?, allowedOrigins?, requireScope?, errorText?, logger? })` | `jsonSchema`: pass `buildJsonSchema`. `path`: the adapter registers the route, under `globalPrefix`. `allowedOrigins`: web pages that may call; `'*'` = all, only when each call needs an `Authorization` token, never with cookies |
| `mcp.handle()` | without `path`: return it from a method with `@All()` (not `@Post()`: other methods must get 405). Inject `MoostMcp` in the constructor |
| `@McpTool(name?, { title?, description?, readOnly?, destructive?, idempotent?, openWorld?, output?, scope?, visible?, _meta? })` | name defaults to the method name; `@McpTool({...})` works too |
| `@McpInput()` | the whole input; the parameter type is the `.as` model. No parameter = a tool without input |
| `useMcpCall()` | `{ tool, input, clientInfo?, signal, progress(done, total?, message?) }` |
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
| 6 | Sign-in: a global guard, or `@Authenticate()` on a route of your own (without `path`). Refusing there gives 401; a guard on the tool gives a text to the assistant. |
| 7 | `visible: () => boolean` runs in the HTTP request, for the list and before a call. It has no controller instance: use composables. |
| 8 | `scope: 'x'` calls `requireScope('x', tool)` before the call. Throw `HttpError(403)` with `WWW-Authenticate: Bearer error="insufficient_scope", scope="x"`. |
| 9 | `HttpError` below 500 and `McpToolError` reach the assistant, any other error is logged and read as `Internal error`. `errorText(error)` maps own classes; an error with such a text is not logged. Logged errors are whole and can quote data. |
| 10 | The start fails for: no `MoostHttp`, an input or output that is no object model, `scope` without `requireScope`, two tools of one name. |
| 11 | `readOnly`, `destructive`, ... are hints, no protection. |

## See also

- Validation pipe and models: [pipes.md](pipes.md)
- Guards: [http-auth.md](http-auth.md), [interceptors.md](interceptors.md)
- Docs: https://moost.org/mcp/
