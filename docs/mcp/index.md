# Tools for AI Assistants (MCP)

An AI assistant, such as Claude or ChatGPT, can call functions of your app: find an order, book an appointment. It learns from the app which functions there are, what they do and which input they take. This is the Model Context Protocol, MCP, and such a function is a **tool**.

In Moost a tool is a method of a controller. Its input is a model in an [Atscript](/validation/) file, so you do not write a second schema for the assistant.

## Install

```bash
npm install @moostjs/event-mcp @moostjs/event-http @modelcontextprotocol/server
```

`@modelcontextprotocol/server` is the official package for the protocol. The steps below need a project that reads `.as` files, see [Validation](/validation/#set-it-up).

## The first tool

**1. The model.** The assistant reads the label and the descriptions:

```atscript
// src/find-animals.as
@meta.label 'Find animals'
@meta.description 'Finds the animals of the practice by name.'
export interface FindAnimals {
    @meta.description 'A part of the name is enough'
    @expect.minLength 2
    name: string
}
```

**2. The tool:**

```ts
// src/animal.tools.ts
import { McpInput, McpTool } from '@moostjs/event-mcp'
import { Controller } from 'moost'
import { AnimalsService } from './animals.service'
import { FindAnimals } from './find-animals.as'

@Controller()
export class AnimalTools {
  constructor(private animals: AnimalsService) {}

  @McpTool('find_animals', { readOnly: true })
  find(@McpInput() input: FindAnimals) {
    return { found: this.animals.find(input.name) }
  }
}
```

**3. The app:**

```ts
// src/main.ts
import { validatorPipe } from '@atscript/moost-validator'
import { buildJsonSchema } from '@atscript/typescript/utils'
import { MoostHttp } from '@moostjs/event-http'
import { MoostMcp } from '@moostjs/event-mcp'
import { Moost } from 'moost'
import { AnimalTools } from './animal.tools'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.adapter(new MoostMcp({ name: 'Vet practice', path: '/mcp', jsonSchema: buildJsonSchema }))
app.applyGlobalPipes(validatorPipe())
app.registerControllers(AnimalTools)
await app.init()
http.listen(3000)
```

The tools are served at `http://localhost:3000/mcp`. Add this address to an assistant, for example to Claude Code:

```bash
claude mcp add --transport http vet http://localhost:3000/mcp
```

A wrong input comes back as `name: Expected string, got number`, so the assistant can correct itself.

::: warning The pipe checks the input
The schema only tells the assistant what to send. Without `validatorPipe()` your method gets whatever comes.
:::

### `null` for a field that is left out

Some assistants send `null` for an optional field, and the check allows it. But TypeScript says `page?: number`, and in `const { page = 1 } = input` a `null` stays `null`. This pipe removes it:

```ts
// src/drop-nulls.ts
import { dropOptionalNulls, isAnnotatedType } from '@atscript/typescript/utils'
import { definePipeFn, TPipePriority } from 'moost'

export const dropNulls = definePipeFn((value, { targetMeta }) => {
  const type = targetMeta?.type
  return isAnnotatedType(type) ? dropOptionalNulls(type, value) : value
}, TPipePriority.BEFORE_VALIDATE)
```

```ts
find(@McpInput() @Pipe(dropNulls) input: FindAnimals) {
```

A field with the type `string | null` keeps its `null`.

### A tool that checks its input itself

For example, a tool that saves the good entries and names the bad ones. This decorator tells `validatorPipe()` to leave the argument alone:

```ts
import { getMoostMate } from 'moost'

const Unchecked = () => getMoostMate().decorate('validated', true)
```

```ts
save(@McpInput() @Unchecked() input: SaveAnimals) {
```

The assistant still learns the schema. Now nothing but your code checks the input.

## Describe a tool

The assistant chooses a tool by its description. Write what the tool does and when to use it.

| | Where it comes from |
|---|---|
| name | the first argument of `@McpTool()`, else the name of the method |
| title | the option `title`, else `@Label()` of the method, else `@meta.label` of the input model |
| description | the option `description`, else `@Description()` of the method, else `@meta.description` of the input model |
| input | the type of the `@McpInput()` parameter. Without this parameter the tool has no input |

`@meta.description` is also shown to people, for example in a form. A hint for the assistant alone comes from [an annotation of your own](https://atscript.dev/packages/typescript/json-schema-llm#describe):

```ts
new MoostMcp({
  name: 'Vet practice',
  path: '/mcp',
  jsonSchema: (type, options) =>
    buildJsonSchema(type, { ...options, describe: (field) => field.metadata.get('vet.ask') }),
})
```

Hints tell the assistant how careful to be: `readOnly`, `destructive`, `idempotent` and `openWorld`. An assistant may ask its user before it calls a `destructive` tool. Hints protect nothing.

```ts
@McpTool('delete_animal', { destructive: true, description: 'Deletes an animal for good.' })
delete(@McpInput() input: AnimalId) {
  return this.animals.delete(input.id)
}
```

ChatGPT hands over a file only for fields that you name in `_meta`:

```ts
@McpTool('add_document', { _meta: { 'openai/fileParams': ['file'] } })
```

The other arguments of a method can read the HTTP request, for example with `@Header()` or `@Ip()`. Do not use `@Body()`: it is the message of the protocol.

## The result

Return an object, a text, or nothing. For images and links there is `mcpResult()`, see [the tools of Wooks](https://wooks.moost.org/mcp/#what-a-tool-returns).

With `output` you give the model of the result:

```ts
@McpTool('get_animal', { readOnly: true, output: Animal })
get(@McpInput() input: AnimalId) {
  return this.animals.get(input.id)
}
```

- The assistant learns the schema of the result.
- Fields that the model does not declare are left out. So a new column of a table does not reach the assistant.
- A result that does not fit the model is not sent. It is a mistake in your app: the log names the tool and the fields, not their values, and the assistant reads `Internal error`.
- What you return with `mcpResult()` is sent as it is, unchecked.

## During a call

`useMcpCall()` has more about the current call:

```ts
import { McpInput, McpTool, useMcpCall } from '@moostjs/event-mcp'

@McpTool('import_animals')
async import(@McpInput() input: ImportAnimals) {
  const { signal, progress } = useMcpCall()
  for (const [i, file] of input.files.entries()) {
    await this.animals.import(file, signal)
    progress(i + 1, input.files.length)
  }
}
```

`progress()` tells the assistant how far the work is. `signal` is aborted when the client closes the connection. There is more in the [Wooks docs](https://wooks.moost.org/mcp/#long-work).

A call is an event of its own, inside the HTTP request that brings it. Pipes, interceptors, logging and [`FOR_EVENT`](/moost/di/scopes) classes work as for any event.

::: tip Global interceptors run twice
They run for the HTTP request, and again for the call of the tool. To do something only once, look at the kind of the event: `current().get(eventTypeKey)` is `'http'` or `'mcp'`.

An interceptor that writes errors to a log also sees those of your tools, and their texts may hold private data, such as the name of a file. That there is a request, as in `current().has(httpKind.keys.req)`, does not tell the two apart: a call can read its request.
:::

## Options of the adapter

| Option | Meaning |
|---|---|
| `name`, `version` | the name and the version of the app, as the assistant sees them |
| `path` | the path of the tools, under the `globalPrefix` of the app. Protected by the [global guard](#a-route-of-your-own) only |
| `jsonSchema` | `buildJsonSchema` of `@atscript/typescript/utils` |
| `instructions` | a text for the assistant about the whole app. A function can depend on the user |
| `allowedOrigins` | web pages that may call the tools. Other requests with an `Origin` header get 403, assistants send none. `'*'` allows [every page](https://wooks.moost.org/mcp/#requests-from-web-pages): only when each call needs a token in the `Authorization` header |
| `requireScope` | checks the `scope` of a tool, see [Rights and errors](./rights#oauth-scopes) |
| `errorText` | the text for an error of your own |
| `logger` | a logger in place of that of the HTTP adapter |

### A route of your own

An assistant sends all its calls to one address of your app. With the option `path`, Moost makes this route for you. It has no guard of its own: the global guard of the app protects it, the one from `app.applyGlobalInterceptors()`. **Without a global guard, the route is open to everybody.**

Write the route yourself when it needs something of its own, for example a login with a token that the rest of the app does not have. Leave out `path`, and pass the request on with `handle()`:

```ts
import { All, Authenticate } from '@moostjs/event-http'
import { MoostMcp } from '@moostjs/event-mcp'
import { Controller } from 'moost'

@Controller('assistants') // the address is /assistants
export class AssistantsController {
  constructor(private mcp: MoostMcp) {}

  @All('')
  @Authenticate(tokenGuard) // without a valid token: 401, no tool runs
  handle() {
    return this.mcp.handle() // finds the tool, calls it and answers
  }
}
```

The method is only the door: `tokenGuard` decides who comes in, and `this.mcp.handle()` does all the rest. How to write such a guard is in [Authentication](/webapp/auth#_1-check-the-token-remember-the-user).

- **Use `@All()`, not `@Post()`.** Assistants send a `POST`. Some first try another method, and `handle()` gives them the status 405 that they expect.
- **The guard runs before the body is read**, so a request without a login costs little. The [body limits](/webapp/security) of the route count.
- **The checks of a tool come later**: `visible`, `scope` and its own interceptors run when the body is in.
- **One call for each request.** A list of messages gets the status 400.

## Test a tool

Call the app with the official client (`npm install -D @modelcontextprotocol/client`):

```ts
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const client = new Client({ name: 'test', version: '1.0.0' })
await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp')))
const result = await client.callTool({ name: 'find_animals', arguments: { name: 'Rex' } })
await client.close()
```

## Next

- [Rights and errors](./rights): who may call a tool, and what the assistant reads when it fails.
- [Validation](/validation/): the rules of a model.
- [Tools in Wooks](https://wooks.moost.org/mcp/): the same without controllers.
