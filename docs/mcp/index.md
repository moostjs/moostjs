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

**3. The route.** An assistant sends all its calls to one address of your app. A method with `@Mcp()` answers there:

```ts
// src/assistants.controller.ts
import { Mcp } from '@moostjs/event-mcp'
import { Controller } from 'moost'

@Controller()
export class AssistantsController {
  @Mcp()
  mcp() {} // the address is /mcp
}
```

The method stays empty: `@Mcp()` finds the tool, calls it and answers.

**4. The app:**

```ts
// src/main.ts
import { validatorPipe } from '@atscript/moost-validator'
import { buildJsonSchema } from '@atscript/typescript/utils'
import { MoostHttp } from '@moostjs/event-http'
import { MoostMcp } from '@moostjs/event-mcp'
import { Moost } from 'moost'
import { AnimalTools } from './animal.tools'
import { AssistantsController } from './assistants.controller'

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.adapter(new MoostMcp({ name: 'Vet practice', jsonSchema: buildJsonSchema }))
app.applyGlobalPipes(validatorPipe())
app.registerControllers(AssistantsController, AnimalTools)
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

::: warning Everybody can call this address
The route has no guard yet. It is protected like any other route, see [The route](#the-route).
:::

### `null` for a field that is left out

Some assistants send `null` for an optional field, and the check allows it. But TypeScript says `page?: number`, and in `const { page = 1 } = input` a `null` stays `null`. This pipe removes it, for the input of all tools:

```ts
import { dropNullsPipe, validatorPipe } from '@atscript/moost-validator'

app.applyGlobalPipes(dropNullsPipe(), validatorPipe())
```

A field with the type `string | null` keeps its `null`. The bodies of your other routes are not touched.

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

## The route

`@Mcp()` makes a normal route. The prefix of the controller counts, and without a path the address is the name of the method: `@Mcp('assistants')` or `@Mcp()`.

It is protected like any other route: by the global guard of the app, or by a guard on the controller or the method. Here it asks for a token, and the rest of the app does not:

```ts
import { Authenticate } from '@moostjs/event-http'
import { Mcp } from '@moostjs/event-mcp'
import { Controller } from 'moost'

@Controller()
export class AssistantsController {
  @Mcp()
  @Authenticate(tokenGuard) // without a valid token: 401, no tool runs
  mcp() {}
}
```

How to write such a guard is in [Authentication](/webapp/auth#_1-check-the-token-remember-the-user).

- **The guard runs before the body is read**, so a request without a login costs little.
- **Set a limit for the size of a call**, if your tools take no files: `@BodySizeLimit(200_000)` of `@moostjs/event-http` beside `@Mcp()`. A larger one gets the status 413 before it is read. The [normal limit](/webapp/security) is 10 MB, and a call of that size can keep the server busy for seconds.
- **The checks of a tool come later**: `visible`, `scope` and its own interceptors run when the body is in.
- **The route takes every HTTP method.** Assistants send a `POST`. Some first try another method, and get the status 405 that they expect.
- **One call for each request.** A list of messages gets the status 400.

### Code in the method

The method is called for every request of an assistant, before `@Mcp()` answers. Its arguments work as in any route, so you can write a log or make a check of your own:

```ts
import { Authenticate, Body, Ip } from '@moostjs/event-http'
import { Mcp } from '@moostjs/event-mcp'
import { Controller, useLogger } from 'moost'

@Controller()
export class AssistantsController {
  @Mcp()
  @Authenticate(tokenGuard)
  mcp(@Body() message: any, @Ip() ip: string) {
    // 10.0.0.7 tools/call find_animals
    useLogger('mcp').log(`${ip} ${message?.method} ${message?.params?.name ?? ''}`)
  }
}
```

`message` is the message of the protocol, unchecked: `initialize` when an assistant connects, `tools/list` for the list, `tools/call` for a call. An error that you throw refuses the request. If you return something, that is the answer, and no tool runs.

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
  jsonSchema: (type, options) =>
    buildJsonSchema(type, { ...options, describe: (field) => field.metadata.get('vet.ask') }),
})
```

Hints tell the assistant how careful to be. An assistant may ask its user before it calls a tool that can do harm. Hints protect nothing.

| Hint | Meaning | Without it |
|---|---|---|
| `readOnly` | the tool changes nothing | it may change something |
| `destructive` | it may delete or overwrite something | it may. Write `destructive: false` for a tool that only adds |
| `idempotent` | a second call with the same input changes nothing more | it may change more |
| `openWorld` | it reaches the world outside of your app, for example the web | it may |

With `readOnly: true` the next two have no meaning. For `openWorld` there is an option for all tools: `new MoostMcp({ openWorld: false })`.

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

**Never return a whole list.** It works with ten rows, and stops when the table has grown: assistants close the connection after a few megabytes, and long before that the rows fill up what the model can read. Give the tool a `limit` and return the total too, so that the assistant knows that there is more:

```ts
@McpTool('list_animals', { readOnly: true, output: AnimalList })
async list(@McpInput() { search, skip = 0, limit = 20 }: ListAnimals) {
  const { rows, total } = await this.animals.find(search, skip, Math.min(limit, 50))
  return { rows, total }
}
```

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

## Prompts

A **prompt** is a ready-made text that a person picks in the program of the assistant, so nobody has to type it again. The assistant chooses a tool, a person chooses a prompt.

In Moost it is a method that returns the text:

```ts
import { McpPrompt } from '@moostjs/event-mcp'
import { Controller } from 'moost'

@Controller()
export class AnimalPrompts {
  @McpPrompt('plan_check_up', {
    title: 'Plan a check-up',
    description: 'Finds an animal and suggests days for its yearly check-up.',
  })
  planCheckUp() {
    return 'Ask me for the name of my animal. Find it, then suggest three days for its check-up.'
  }
}
```

In Claude Code this is the command `/mcp__vet__plan_check_up`, if you added the server with the name `vet`.

- The name is that of the method if you leave it out. `@Label()` and `@Description()` of the method also give the title and the description.
- A prompt has no input, so do not use `@McpInput()`.
- Interceptors, guards and `visible` work [as for a tool](./rights#guard-a-tool). There is no `scope`. The program of the assistant shows an error to the person, with the texts of [these rules](./rights#what-the-assistant-reads).
- If the method returns anything but a text, that is an error of your app: it is in the log, and the person reads `Internal error`.

If the names are known only when the app starts, for example from a folder with texts, add the prompts after `app.init()`:

```ts
const mcp = app.adapter(new MoostMcp({ name: 'Vet practice' }))
await app.init()
for (const { name, description, text } of await loadPrompts()) {
  mcp.getMcpApp().prompt(name, { description }, () => text)
}
http.listen(3000)
```

`loadPrompts()` is your own function. Interceptors run for the HTTP request, but not for the call of such a prompt.

## Options of the adapter

| Option | Meaning |
|---|---|
| `name`, `version` | the name and the version of the app, as the assistant sees them |
| `jsonSchema` | `buildJsonSchema` of `@atscript/typescript/utils` |
| `instructions` | a text for the assistant about the whole app. A function can depend on the user |
| `allowedOrigins` | web pages that may call the tools. Other requests with an `Origin` header get 403, assistants send none. `'*'` allows [every page](https://wooks.moost.org/mcp/#requests-from-web-pages): only when each call needs a token in the `Authorization` header |
| `requireScope` | checks the `scope` of a tool, see [Rights and errors](./rights#oauth-scopes) |
| `openWorld` | the [hint](#describe-a-tool) `openWorld` for all tools that do not have their own |
| `errorText` | the text for an error of your own |
| `logError` | writes an unexpected error to [a log of your own](./rights#what-the-assistant-reads) |
| `logger` | a logger in place of that of the HTTP adapter |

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
