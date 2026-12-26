/**
 * Stand-ins for Atscript types and `buildJsonSchema`, by their shape: `@atscript/typescript`
 * depends on moost, so its import would be circular. Fields have a type name; `?` is optional.
 */
type TFields = Record<string, 'string' | 'number' | 'string?' | 'number?'>

interface TStandIn {
  type: { kind: string }
  fields: TFields
}

export class StandInValidatorError extends Error {
  name = 'Validation Error'

  constructor(readonly errors: { path: string; message: string }[]) {
    super(errors[0].message)
  }
}

export function model(fields: TFields, metadata: Record<string, string> = {}, kind = 'object') {
  return class {
    static __is_atscript_annotated_type = true
    static type = { kind }
    static fields = fields
    static metadata = new Map(Object.entries(metadata))

    static validator(opts?: { unknownProps?: string }) {
      return {
        validate(value: any) {
          const errors: { path: string; message: string }[] = []
          if (typeof value !== 'object' || value === null) {
            throw new StandInValidatorError([{ path: '', message: 'Expected object' }])
          }
          for (const [path, type] of Object.entries(fields)) {
            const expected = type.replace('?', '')
            if (value[path] === undefined ? !type.endsWith('?') : typeof value[path] !== expected) {
              errors.push({ path, message: `Expected ${expected}, got ${typeof value[path]}` })
            }
          }
          for (const path of Object.keys(value)) {
            if (!(path in fields)) {
              if (opts?.unknownProps === 'strip') {
                delete value[path]
              } else {
                errors.push({ path, message: 'Unexpected property' })
              }
            }
          }
          if (errors.length > 0) {
            throw new StandInValidatorError(errors)
          }
          return true
        },
      }
    }
  }
}

export function buildJsonSchema(type: TStandIn, opts?: { closed?: boolean }) {
  if (type.type.kind !== 'object') {
    return { type: 'string' }
  }
  const fields = Object.entries(type.fields)
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map(([k, v]) => [k, { type: v.replace('?', '') }])),
    required: fields.filter(([, v]) => !v.endsWith('?')).map(([k]) => k),
    ...(opts?.closed && { additionalProperties: false }),
  }
}
