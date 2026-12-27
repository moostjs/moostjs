import { HttpError } from '@moostjs/event-http'
import { McpResult } from '@wooksjs/event-mcp'

import type { TMcpJsonSchemaBuilder } from './types'

/** What the adapter uses of an Atscript type. By its shape: `@atscript/typescript` depends on moost. */
export interface TModel {
  __is_atscript_annotated_type: true
  metadata: { get(name: string): unknown }
  validator(opts?: { unknownProps?: 'strip' }): { validate(value: unknown): unknown }
}

/** The model and its JSON Schema. Throws at the start of the app for anything but an object. */
export function readModel(
  type: unknown,
  jsonSchema: TMcpJsonSchemaBuilder | undefined,
  where: string,
  options?: { optionalNull?: boolean },
): { model: TModel; schema: Record<string, unknown> } {
  if (!(type as TModel | undefined)?.__is_atscript_annotated_type) {
    throw new Error(
      `[moost-mcp] ${where} must be a model of an .as file. If it is one, import it without ` +
        `"import type": the class is needed when the app runs`,
    )
  }
  if (!jsonSchema) {
    throw new Error(
      `[moost-mcp] ${where} is a model, so MoostMcp needs the option "jsonSchema": ` +
        `buildJsonSchema of @atscript/typescript/utils`,
    )
  }
  const schema = jsonSchema(type, { closed: true, ...options })
  if (schema.type !== 'object') {
    throw new Error(`[moost-mcp] ${where} must be an object, for example an interface`)
  }
  return { model: type as TModel, schema: withPrefixItems(schema) as Record<string, unknown> }
}

/**
 * A copy of `schema` in which a tuple has its items in `prefixItems`. MCP reads a schema as JSON
 * Schema 2020-12, and there a client refuses the whole tool for the older form, a list in `items`.
 * `maxItems` ends the list, and not `items: false`: a client that reads draft-07 does not know
 * `prefixItems`, and would refuse every tuple.
 */
function withPrefixItems(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map(withPrefixItems)
  }
  if (typeof schema !== 'object' || schema === null) {
    return schema
  }
  const copy = Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [key, withPrefixItems(value)]),
  )
  if (Array.isArray(copy.items) && copy.additionalItems === false) {
    const { additionalItems: _, items, ...rest } = copy
    return { maxItems: items.length, ...rest, prefixItems: items }
  }
  return copy
}

/** Checks a result against its model and leaves out what the model does not declare. */
export function resultChecker(model: TModel, tool: string): (result: unknown) => unknown {
  const validator = model.validator({ unknownProps: 'strip' })
  return (result) => {
    if (result instanceof McpResult) {
      return result
    }
    // as it is sent: a Date is a text there. And a copy, because the validator deletes fields
    const sent: unknown = result === undefined ? undefined : JSON.parse(JSON.stringify(result))
    try {
      validator.validate(sent)
    } catch (error) {
      // An error of the app: as a validation error it would reach the assistant. The log gets
      // where it is wrong, and not the messages, which can quote the data
      const errors = (error as { errors?: { path: string; code?: string }[] }).errors
      const places = errors?.map(
        ({ path, code }) => `${path || 'the result'}${code ? ` (${code})` : ''}`,
      )
      const mismatch = new Error(
        `The result of the tool "${tool}" does not fit its model: ${places?.join(', ')}`,
      )
      mismatch.name = 'McpResultError'
      throw mismatch
    }
    return sent
  }
}

/**
 * The lines `path: message` of a validation error: a `ValidatorError` of Atscript, or the
 * `HttpError` that an interceptor made of it.
 */
export function validationText(error: unknown): string | undefined {
  const { errors } = (
    error instanceof HttpError ? (error.body.statusCode < 500 ? error.body : {}) : (error ?? {})
  ) as { errors?: unknown }
  if (!Array.isArray(errors) || errors.length === 0 || !errors.every(isFieldError)) {
    return undefined
  }
  return errors.map(({ path, message }) => (path ? `${path}: ${message}` : message)).join('\n')
}

function isFieldError(error: unknown): error is { path: string; message: string } {
  const { path, message } = (error ?? {}) as { path?: unknown; message?: unknown }
  // an Error of Node has a `path` too, that of a file
  return !(error instanceof Error) && typeof path === 'string' && typeof message === 'string'
}
