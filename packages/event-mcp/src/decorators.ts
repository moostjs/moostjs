import { useMcpCall } from '@wooksjs/event-mcp'
import type { TEmpty, TMoostMetadata } from 'moost'
import { getMoostMate, Resolve } from 'moost'

import type { TMcpHandlerMeta, TMoostMcpPromptOptions, TMoostMcpToolOptions } from './types'

/** `paramSource` of an argument with the input of a tool. */
export const MCP_INPUT = 'MCP_INPUT'

/** Handler type of a prompt. That of a tool is `MCP`. */
export const MCP_PROMPT = 'MCP_PROMPT'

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
  return decorateHandler('MCP', name, options)
}

/**
 * ## Define a prompt: a ready-made text that a person picks in the program of the assistant
 * ### @MethodDecorator
 *
 * The method returns the text.
 *
 * @param name - name of the prompt, default: the name of the method
 * @param options - title, description and who may see the prompt
 *
 * @example
 * ```ts
 * @McpPrompt('plan_check_up', { description: 'Plan a yearly check-up' })
 * planCheckUp() {
 *   return 'Ask me for the name of the animal. Then find it and suggest three days.'
 * }
 * ```
 */
export function McpPrompt(name?: string, options?: TMoostMcpPromptOptions): MethodDecorator
export function McpPrompt(options: TMoostMcpPromptOptions): MethodDecorator
export function McpPrompt(
  name?: string | TMoostMcpPromptOptions,
  options?: TMoostMcpPromptOptions,
): MethodDecorator {
  return decorateHandler(MCP_PROMPT, name, options)
}

function decorateHandler(
  type: string,
  name?: string | TMcpHandlerMeta,
  options?: TMcpHandlerMeta,
): MethodDecorator {
  const own = typeof name === 'object' ? name : options
  const path = typeof name === 'string' ? name : undefined
  return getMoostMate<TEmpty, TMoostMetadata<TMcpHandlerMeta>>().decorate(
    'handlers',
    { ...own, path, type },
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
