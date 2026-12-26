import type { TWooksMcpOptions } from '@wooksjs/event-mcp'

/** Options of {@link MoostMcp}. */
export interface TMoostMcpOptions extends TWooksMcpOptions {
  /**
   * The path of the HTTP route that serves the tools, under the `globalPrefix` of the app. Global
   * interceptors run for its requests. Leave it out to write the route yourself: a method of a
   * controller with `@All()` that returns `mcp.handle()`.
   */
  path?: string
  /**
   * Makes the JSON Schema of a model: `buildJsonSchema` of `@atscript/typescript/utils`. Needed as
   * soon as a tool has an input or an `output` model.
   */
  jsonSchema?: TMcpJsonSchemaBuilder
  /**
   * Checks the `scope` of a tool before a call, in the context of the HTTP request. What it throws
   * answers the request itself: throw an `HttpError(403)` with a `WWW-Authenticate` header.
   */
  requireScope?: (scope: string, tool: string) => void | Promise<void>
}

export type TMcpJsonSchemaBuilder = (
  // the parameter is the annotated type of `@atscript/typescript`, which depends on moost
  // oxlint-disable-next-line typescript/no-explicit-any
  type: any,
  opts?: { closed?: boolean },
) => Record<string, unknown>

/** Options of {@link McpTool}. */
export interface TMoostMcpToolOptions {
  /** The name for people. Default: `@Label()` of the method, else `@meta.label` of the input model. */
  title?: string
  /**
   * What the tool does and when to use it: the assistant chooses a tool by this text. Default:
   * `@Description()` of the method, else `@meta.description` of the input model.
   */
  description?: string
  /** Hint: the tool changes nothing. */
  readOnly?: boolean
  /** Hint: the tool may delete or overwrite something. */
  destructive?: boolean
  /** Hint: a second call with the same input changes nothing more. */
  idempotent?: boolean
  /** Hint: the tool reaches the world outside of the app, for example the web. */
  openWorld?: boolean
  /**
   * The model of the result. The assistant learns it, and the result is checked against it before
   * it is sent. Fields that the model does not declare are left out.
   */
  output?: unknown
  /** The right that the connection needs, see `requireScope` of the adapter. */
  scope?: string
  /** Whether the user of this HTTP request has the tool. */
  visible?: () => boolean | Promise<boolean>
  /** Metadata for the program of the assistant. */
  _meta?: Record<string, unknown>
}

/** Handler metadata of a tool. */
export type TMcpHandlerMeta = TMoostMcpToolOptions
