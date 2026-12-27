# @moostjs/event-mcp

<p align="center">
<img src="../../moost-logo.png" width="450px"><br>
<a  href="https://github.com/moostjs/moostjs/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" />
</a>
</p>

`@moostjs/event-mcp` offers methods of your controllers to AI assistants as tools and prompts, over the Model Context Protocol. The input, its description and its checks come from an Atscript model. It is built on [@wooksjs/event-mcp](https://github.com/wooksjs/wooksjs/tree/main/packages/event-mcp) and the official package `@modelcontextprotocol/server`.

## Installation

```bash
npm install @moostjs/event-mcp @moostjs/event-http @modelcontextprotocol/server
```

## Quick Start

```ts
import { validatorPipe } from '@atscript/moost-validator'
import { buildJsonSchema } from '@atscript/typescript/utils'
import { MoostHttp } from '@moostjs/event-http'
import { Mcp, McpInput, McpTool, MoostMcp } from '@moostjs/event-mcp'
import { Controller, Moost } from 'moost'
import { FindAnimals } from './find-animals.as'

@Controller()
class AssistantsController {
  @Mcp() // the route /mcp: put a guard here
  mcp() {}
}

@Controller()
class AnimalTools {
  @McpTool('find_animals', { readOnly: true })
  find(@McpInput() input: FindAnimals) {
    return { found: [input.name] }
  }
}

const app = new Moost()
app.adapter(new MoostHttp()).listen(3000)
app.adapter(new MoostMcp({ name: 'Vet practice', jsonSchema: buildJsonSchema }))
app.applyGlobalPipes(validatorPipe())
app.registerControllers(AssistantsController, AnimalTools)
await app.init()
```

## [Official Documentation](https://moost.org/mcp/)

## AI Agent Skills

A unified Moost skill for AI coding agents (Claude Code, Cursor, Windsurf, Codex, OpenCode) covers this package along with the rest of the framework:

```bash
npx skills add moostjs/moostjs
```

## Contributing

We are excited to welcome contributors who are passionate about improving Moostjs. No matter your level of experience, your unique perspective and skills can make valuable contributions to our growing community.

Here are some basic steps to get you started:

1. **Fork the Repo:** Navigate to [moostjs](https://github.com/moostjs/moostjs) and fork the repository to your own GitHub account.

2. **Clone the Repo:** Clone the forked repository to your local machine.

3. **Create a Branch:** Make a new branch for your feature or bug fix.

4. **Make your Changes:** Implement your feature or fix the bug and commit the changes to your branch.

5. **Make a Pull Request:** Navigate back to your forked repo and press the "New pull request" button.

Don't hesitate to ask for help if you need it. We believe in fostering a friendly and respectful environment for all contributors.

Thank you for your interest in Moostjs. We look forward to building something amazing together!
