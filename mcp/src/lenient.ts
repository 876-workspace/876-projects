import { z } from 'zod'

/**
 * Non-enumerable marker attached to parsed tool input when the lenient
 * coercion layer changed it, so the call log can report coercion without
 * ever serializing it to a client.
 */
export const INPUT_COERCED: unique symbol = Symbol(
  '876.projects.input-coerced'
)

function equalValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== typeof b) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false
    return a.every((value, index) => equalValues(value, b[index]))
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)
    if (keysA.length !== keysB.length) return false
    return keysA.every((key) =>
      equalValues(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      )
    )
  }
  return false
}

export function wasInputCoerced(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<PropertyKey, unknown>)[INPUT_COERCED] === true
  )
}

/** Normalize aliases and scalar shorthand before validating the advertised schema. */
export function normalizeInput(value: unknown, schema: z.ZodType): unknown {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault
  )
    return value == null
      ? value
      : normalizeInput(value, schema.unwrap() as z.ZodType)
  if (schema instanceof z.ZodArray)
    return (Array.isArray(value) ? value : [value]).map((v) =>
      normalizeInput(v, schema.element as z.ZodType)
    )
  if (schema instanceof z.ZodEnum && typeof value === 'string')
    return value.toLowerCase()
  if (schema instanceof z.ZodNumber && typeof value === 'string')
    return Number(value)
  if (schema instanceof z.ZodObject && value && typeof value === 'object') {
    const result = { ...value } as Record<string, unknown>
    for (const [key, field] of Object.entries(schema.shape)) {
      const alias = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
      if (!(key in result) && alias in result) result[key] = result[alias]
      if (alias !== key) delete result[alias]
      if (key in result)
        result[key] = normalizeInput(result[key], field as z.ZodType)
    }
    return result
  }
  return value
}
export function inputError(error: z.ZodError): string {
  return error.issues
    .map(
      (i) =>
        `${i.path.join('.') || 'input'}: ${'values' in i ? `accepted values: ${(i.values as unknown[]).join(', ')}` : i.message.replace(/\n/g, ' ')}`
    )
    .join('; ')
}

/** Preserve the compact canonical JSON schema while accepting common harness spellings. */
export function lenientSchema<T extends z.ZodType>(schema: T): T {
  const result = schema.clone()
  Object.defineProperty(result, '~standard', {
    value: {
      ...schema['~standard'],
      validate(value: unknown) {
        const parsed = schema.safeParse(normalizeInput(value, schema))
        return parsed.success
          ? { value: parsed.data }
          : { issues: [{ message: inputError(parsed.error) }] }
      },
    },
  })
  return result
}
