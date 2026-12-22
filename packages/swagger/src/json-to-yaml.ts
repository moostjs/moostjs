/** Starts with a letter, `_`, `$` or `/` and holds nothing YAML gives a meaning to. */
const PLAIN_STRING = /^[\w$/][\w $./,(){}-]*$/
/** What YAML 1.1 or 1.2 reads as something else than a string: numbers and dates, or a keyword. */
const NOT_A_STRING = /^\d|^(?:true|false|null|yes|no|on|off|y|n)$/i

/** Plain only when that is certainly read back as the same string, else a JSON (= YAML) string. */
function quoteString(str: string): string {
  return PLAIN_STRING.test(str) && !str.endsWith(' ') && !NOT_A_STRING.test(str)
    ? str
    : JSON.stringify(str).replaceAll(
        /[\u007F-\u009F\u2028\u2029\uFEFF]/g,
        (ch) => `\\u${ch.codePointAt(0)!.toString(16).padStart(4, '0')}`,
      )
}

function serializeValue(value: unknown, indent: number): string {
  if (value === null || value === undefined) {
    return 'null'
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false'
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'null'
  }
  if (typeof value === 'string') {
    return quoteString(value)
  }

  const pad = '  '.repeat(indent)
  const childPad = '  '.repeat(indent + 1)

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]'
    }
    const lines: string[] = []
    for (const item of value) {
      if (isObject(item) || Array.isArray(item)) {
        // Serialize at child indent, then replace leading padding on first line with "- "
        // (an empty collection is inline: no padding)
        const nested = serializeValue(item, indent + 1)
        lines.push(`${pad}- ${isEmpty(nested) ? nested : nested.slice(childPad.length)}`)
      } else {
        lines.push(`${pad}- ${serializeValue(item, 0)}`)
      }
    }
    return lines.join('\n')
  }

  if (isObject(value)) {
    const entries = Object.entries(value).filter((entry) => entry[1] !== undefined)
    if (entries.length === 0) {
      return '{}'
    }
    const lines: string[] = []
    for (const [key, val] of entries) {
      const yamlKey = quoteString(key)
      if (isObject(val) || Array.isArray(val)) {
        const nested = serializeValue(val, indent + 1)
        if (isEmpty(nested)) {
          lines.push(`${pad}${yamlKey}: ${nested}`)
        } else {
          lines.push(`${pad}${yamlKey}:\n${nested}`)
        }
      } else {
        lines.push(`${pad}${yamlKey}: ${serializeValue(val, 0)}`)
      }
    }
    return lines.join('\n')
  }

  return String(value)
}

/** Whether a serialized collection is empty: written inline, not as a block. */
function isEmpty(nested: string): boolean {
  return nested === '[]' || nested === '{}'
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function jsonToYaml(value: unknown): string {
  return `${serializeValue(value, 0)}\n`
}
