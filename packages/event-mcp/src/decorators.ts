import { useMcpCall } from '@wooksjs/event-mcp'
import type { TEmpty, TMoostMetadata } from 'moost'
import { getMoostMate, Resolve } from 'moost'

import type { TMcpHandlerMeta, TMoostMcpToolOptions } from './types'

/** `paramSource` of an argument with the input of a tool. */
export const MCP_INPUT = 'MCP_INPUT'

/**
 * ## Define a tool for AI assistants
 * ### @MethodDecorator
 *
 * @param name - name of the tool, default: the name of the method
 * @param options - title, description, hints, the model of the result and who may call the tool
 *
 * @example
 * ```ts
 * @McpTool('find_animals', { readOnly: true })
 * find(@McpInput() input: FindAnimals) {
 *   return this.animals.find(input.name)
 * }
 * ```
 */
export function McpTool(name?: string, options?: TMoostMcpToolOptions): MethodDecorator
export function McpTool(options: TMoostMcpToolOptions): MethodDecorator
export function McpTool(
  name?: string | TMoostMcpToolOptions,
  options?: TMoostMcpToolOptions,
): MethodDecorator {
  const own = typeof name === 'object' ? name : options
  const path = typeof name === 'string' ? name : undefined
  return getMoostMate<TEmpty, TMoostMetadata<TMcpHandlerMeta>>().decorate(
    'handlers',
    { ...own, path, type: 'MCP' },
    true,
  )
}

/**
 * The input of the tool. The type of the parameter is an Atscript model: the assistant gets its
 * JSON Schema, and `validatorPipe()` checks the input against it.
 * @decorator
 * @paramType object
 */
export function McpInput(): ParameterDecorator {
  const mate = getMoostMate()
  return mate.apply(
    mate.decorate('paramSource', MCP_INPUT),
    Resolve(() => useMcpCall().input, 'input'),
  )
}
