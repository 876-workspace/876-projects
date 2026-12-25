import { z } from 'zod'

/**
 * One published name for each input that names a record: the handler's own
 * name maps to it. A value may be a key, a slug or an id; ids are resolved
 * before the operation runs.
 */
export const REFERENCE_NAMES: Readonly<Record<string, string>> = {
  projectId: 'project',
  projectKey: 'project',
  goalId: 'goal',
  goalKey: 'goal',
  issueId: 'issue',
  issueKey: 'issue',
  planId: 'plan',
  runId: 'run',
  briefId: 'brief',
  typeKey: 'type',
  q: 'search',
}

const squash = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
/** The allowed field an unknown one most likely means, if any. */
export function closestField(
  unknown: string,
  allowed: readonly string[]
): string | undefined {
  const renamed = REFERENCE_NAMES[unknown]
  if (renamed && allowed.includes(renamed)) return renamed
  const bare = squash(unknown)
  return (
    allowed.find((field) => squash(field) === bare) ??
    allowed.find(
      (field) =>
        squash(field).length > 2 &&
        (bare.startsWith(squash(field)) || squash(field).startsWith(bare))
    )
  )
}

/** Fields (dotted paths) whose value was converted from a string by the adapter. */
export type Coercions = string[]

const NUMERIC = /^[+-]?(?:\d+\.?\d*|\.\d+)$/

const asSchema = (schema: unknown) => schema as z.ZodType
const accepts = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).success

function parseJson(value: string, want: 'object' | 'array'): unknown {
  const text = value.trim()
  if (want === 'array' ? !text.startsWith('[') : !text.startsWith('{'))
    return undefined
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return undefined
  }
}

/**
 * Normalize aliases and unambiguous scalar shorthand before validating the
 * advertised schema. A value the target schema already accepts is never
 * touched, so string fields keep their text ("5", "null", "true").
 */
export function normalizeInput(
  value: unknown,
  schema: z.ZodType,
  path = '',
  coerced?: Coercions
): unknown {
  const note = () => {
    if (coerced && path && !coerced.includes(path)) coerced.push(path)
  }
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodNullable
  ) {
    if (value == null) return value
    const inner = asSchema(schema.unwrap())
    if (
      schema instanceof z.ZodNullable &&
      value === 'null' &&
      !accepts(inner, value)
    ) {
      note()
      return null
    }
    return normalizeInput(value, inner, path, coerced)
  }
  if (schema instanceof z.ZodPipe && schema.in instanceof z.ZodType)
    return normalizeInput(value, asSchema(schema.in), path, coerced)
  if (schema instanceof z.ZodUnion) {
    if (accepts(schema, value)) return value
    const found = new Map<string, { value: unknown; coerced: Coercions }>()
    for (const option of schema.options as z.ZodType[]) {
      const trial: Coercions = []
      const next = normalizeInput(value, option, path, trial)
      if (accepts(option, next) && trial.length)
        found.set(JSON.stringify(next), { value: next, coerced: trial })
    }
    if (found.size !== 1) return value
    const [only] = [...found.values()]
    coerced?.push(...only!.coerced.filter((p) => !coerced.includes(p)))
    return only!.value
  }
  if (schema instanceof z.ZodArray) {
    const element = asSchema(schema.element)
    if (typeof value === 'string' && !accepts(schema, value)) {
      const parsed = parseJson(value, 'array')
      if (Array.isArray(parsed)) {
        if (conflictingAlias(parsed, schema, path)) return value
        note()
        return normalizeInput(parsed, schema, path, coerced)
      }
      if (value.trim().startsWith('[')) return value
      note()
      return [normalizeInput(value, element, `${path}.0`, coerced)]
    }
    if (Array.isArray(value))
      return value.map((v, i) =>
        normalizeInput(v, element, `${path}.${i}`, coerced)
      )
    if (value && typeof value === 'object') {
      note()
      return [normalizeInput(value, element, `${path}.0`, coerced)]
    }
    return value
  }
  if (schema instanceof z.ZodEnum && typeof value === 'string') {
    const lower = value.toLowerCase()
    if (!accepts(schema, value) && accepts(schema, lower)) {
      note()
      return lower
    }
  }
  if (typeof value === 'string' && !accepts(schema, value)) {
    if (schema instanceof z.ZodNumber) {
      const text = value.trim()
      if (NUMERIC.test(text) && Number.isFinite(Number(text))) {
        note()
        return Number(text)
      }
    }
    if (schema instanceof z.ZodBoolean) {
      const text = value.trim().toLowerCase()
      if (text === 'true' || text === 'false') {
        note()
        return text === 'true'
      }
    }
    if (schema instanceof z.ZodObject || schema instanceof z.ZodRecord) {
      const parsed = parseJson(value, 'object')
      if (parsed && !Array.isArray(parsed)) {
        if (conflictingAlias(parsed, schema, path)) return value
        note()
        return normalizeInput(parsed, schema, path, coerced)
      }
    }
  }
  if (schema instanceof z.ZodObject && value && typeof value === 'object') {
    const result = { ...value } as Record<string, unknown>
    for (const [key, field] of Object.entries(schema.shape)) {
      const alias = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
      if (key in result && alias !== key && alias in result) continue
      if (!(key in result) && alias in result) {
        result[key] = result[alias]
        if (coerced && !coerced.includes(path ? `${path}.${key}` : key))
          coerced.push(path ? `${path}.${key}` : key)
      }
      if (alias !== key) delete result[alias]
      if (key in result)
        result[key] = normalizeInput(
          result[key],
          field as z.ZodType,
          path ? `${path}.${key}` : key,
          coerced
        )
    }
    return result
  }
  return value
}

function example(schema: z.ZodType | undefined, expected?: string): string {
  let s: unknown = schema
  while (
    s instanceof z.ZodOptional ||
    s instanceof z.ZodNullable ||
    s instanceof z.ZodDefault
  )
    s = s.unwrap()
  if (s instanceof z.ZodEnum) {
    const values = s.options as unknown[]
    return JSON.stringify(values[Math.min(1, values.length - 1)])
  }
  if (s instanceof z.ZodNumber) return '5'
  if (s instanceof z.ZodBoolean) return 'true'
  if (s instanceof z.ZodArray) return `[${example(asSchema(s.element))}]`
  if (s instanceof z.ZodObject || s instanceof z.ZodRecord) return '{}'
  if (s instanceof z.ZodString) return '"text"'
  return (
    {
      number: '5',
      int: '5',
      boolean: 'true',
      array: '["a"]',
      object: '{}',
      string: '"text"',
    }[expected ?? ''] ?? '"value"'
  )
}

function schemaAt(
  schema: z.ZodType,
  path: PropertyKey[]
): z.ZodType | undefined {
  let current: unknown = schema
  for (const key of path) {
    while (
      current instanceof z.ZodOptional ||
      current instanceof z.ZodNullable ||
      current instanceof z.ZodDefault
    )
      current = current.unwrap()
    if (current instanceof z.ZodPipe) current = current.in
    if (current instanceof z.ZodArray) current = current.element
    else if (current instanceof z.ZodObject)
      current = (current.shape as Record<PropertyKey, unknown>)[key]
    else return undefined
  }
  return current instanceof z.ZodType ? current : undefined
}

function valueAt(value: unknown, path: PropertyKey[]): unknown {
  let current = value
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Record<PropertyKey, unknown>)[key]
  }
  return current
}

function describeValue(value: unknown): string {
  if (value === undefined) return 'missing'
  if (value === null) return 'null'
  const text = typeof value === 'string' ? JSON.stringify(value) : String(value)
  const kind = Array.isArray(value) ? 'array' : typeof value
  return `${kind === 'object' ? 'object' : kind} ${text.length > 40 ? `${text.slice(0, 37)}...` : text}`
}

function unwrapSchema(schema: unknown): z.ZodType | undefined {
  let current = schema
  while (
    current instanceof z.ZodOptional ||
    current instanceof z.ZodNullable ||
    current instanceof z.ZodDefault ||
    current instanceof z.ZodPipe
  )
    current = current instanceof z.ZodPipe ? current.in : current.unwrap()
  return current instanceof z.ZodType ? current : undefined
}

/** Loose and explicit-strip objects keep unknown keys; strict and plain objects do not. */
function allowsUnknown(object: z.ZodObject): boolean {
  const catchall = (
    object as z.ZodObject & { _zod: { def: { catchall?: z.ZodType } } }
  )._zod.def.catchall
  if (!catchall) return false
  const inner = unwrapSchema(catchall)
  return (
    inner instanceof z.ZodUnknown ||
    inner instanceof z.ZodAny ||
    inner instanceof z.ZodUndefined
  )
}

function allowedFieldList(object: z.ZodObject): string {
  return (
    Object.keys(object.shape)
      .map((key) => (key === 'q' ? 'q (search field)' : key))
      .join(', ') || 'none'
  )
}

function unknownFieldMessage(
  path: string,
  keys: readonly string[],
  object: z.ZodObject | undefined
): string {
  const shape = object instanceof z.ZodObject ? Object.keys(object.shape) : []
  const renamed: string[] = []
  const unknown: string[] = []
  for (const key of keys) {
    const use = closestField(key, shape)
    if (use) renamed.push(`Unknown field \`${key}\`; use \`${use}\``)
    else unknown.push(key)
  }
  if (!unknown.length) return renamed.join('; ')
  const allowed =
    object instanceof z.ZodObject
      ? `; allowed fields: ${allowedFieldList(object)}`
      : ''
  return [
    ...renamed,
    `${path}: unknown field ${unknown.join(', ')}${allowed}, e.g. remove ${unknown[0]}`,
  ].join('; ')
}

/** Unknown keys a plain or strict object would drop or reject. */
function rejectedUnknownKeys(
  value: unknown,
  schema: z.ZodType
): { keys: string[]; object: z.ZodObject } | undefined {
  const object = unwrapSchema(schema)
  if (!(object instanceof z.ZodObject) || allowsUnknown(object))
    return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const known = new Set(Object.keys(object.shape))
  const keys = Object.keys(value).filter((key) => !known.has(key))
  if (keys.length === 0) return undefined
  return { keys, object }
}

/**
 * Describe each invalid field with its expected type or allowed values and a
 * short example, e.g. `priority: expected one of urgent|high|medium|low|none, e.g. "high"`.
 */
export function inputError(
  error: z.ZodError,
  schema?: z.ZodType,
  input?: unknown
): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join('.') || 'input'
      const field = schema ? schemaAt(schema, issue.path) : undefined
      const received = describeValue(valueAt(input, issue.path))
      const got = input === undefined ? '' : `, got ${received}`
      if (issue.code === 'invalid_value') {
        const values = issue.values as unknown[]
        const eg = JSON.stringify(values[Math.min(1, values.length - 1)])
        return `${path}: accepted values: ${values.join(', ')}, e.g. ${eg}${got}`
      }
      if (issue.code === 'invalid_type') {
        const expected = issue.expected === 'int' ? 'integer' : issue.expected
        return `${path}: expected ${expected}, e.g. ${example(field, issue.expected)}${got}`
      }
      if (issue.code === 'unrecognized_keys') {
        const object = unwrapSchema(issue.path.length ? field : schema)
        return unknownFieldMessage(
          path,
          issue.keys,
          object instanceof z.ZodObject ? object : undefined
        )
      }
      const message = issue.message.replace(/\n/g, ' ')
      return `${path}: expected a valid value (${message}), e.g. ${example(field)}`
    })
    .join('; ')
}

const COERCED = new WeakMap<object, Coercions>()
const INVALID = new WeakMap<object, string>()

function conflictingAlias(
  value: unknown,
  schema: z.ZodType,
  path = ''
): string | undefined {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault
  )
    return conflictingAlias(value, asSchema(schema.unwrap()), path)
  if (schema instanceof z.ZodPipe)
    return conflictingAlias(value, asSchema(schema.in), path)
  if (schema instanceof z.ZodArray && Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const conflict = conflictingAlias(
        value[i],
        asSchema(schema.element),
        `${path}.${i}`
      )
      if (conflict) return conflict
    }
  }
  if (
    !(schema instanceof z.ZodObject) ||
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  )
    return undefined
  const record = value as Record<string, unknown>
  for (const [key, field] of Object.entries(schema.shape)) {
    const alias = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
    const fieldPath = path ? `${path}.${key}` : key
    if (alias !== key && key in record && alias in record) return fieldPath
    const conflict = conflictingAlias(
      record[key] ?? record[alias],
      asSchema(field),
      fieldPath
    )
    if (conflict) return conflict
  }
  return undefined
}

/** Coerced field names recorded for a value the lenient adapter produced. */
export const coercedFields = (value: unknown): Coercions =>
  value && typeof value === 'object' ? (COERCED.get(value) ?? []) : []
/** Validation message when the adapter deferred a failure to the handler. */
export const deferredInputError = (value: unknown): string | undefined =>
  value && typeof value === 'object' ? INVALID.get(value) : undefined

/**
 * Preserve the compact canonical JSON schema while accepting common harness
 * spellings. With `deferErrors`, an invalid input resolves to a marker that
 * the dispatch layer turns into a tool error instead of a protocol error.
 */
export function lenientSchema<T extends z.ZodType>(
  schema: T,
  options: {
    deferErrors?: boolean
    /** Earlier input names still accepted, each mapped to its current name. */
    earlierNames?: Readonly<Record<string, string>>
  } = {}
): T {
  const result = schema.clone()
  const earlier = Object.entries(options.earlierNames ?? {})
  Object.defineProperty(result, '~standard', {
    value: {
      ...schema['~standard'],
      validate(given: unknown) {
        let value = given
        if (
          earlier.length &&
          value &&
          typeof value === 'object' &&
          !Array.isArray(value)
        ) {
          const input = { ...(value as Record<string, unknown>) }
          for (const [old, current] of earlier)
            if (old in input && !(current in input)) {
              input[current] = input[old]
              delete input[old]
            }
          value = input
        }
        const coerced: Coercions = []
        const conflict = conflictingAlias(value, schema)
        if (conflict) {
          const message = `${conflict}: expected one spelling of the field, e.g. ${conflict}; remove the duplicate alias`
          if (!options.deferErrors) return { issues: [{ message }] }
          const marker = {}
          INVALID.set(marker, message)
          return { value: marker }
        }
        const normalized = normalizeInput(value, schema, '', coerced)
        const extra = rejectedUnknownKeys(normalized, schema)
        const parsed = schema.safeParse(normalized)
        if (parsed.success && !extra) {
          if (coerced.length && typeof parsed.data === 'object' && parsed.data)
            COERCED.set(parsed.data, coerced)
          return { value: parsed.data }
        }
        let message = parsed.success
          ? ''
          : inputError(parsed.error, schema, normalized)
        if (extra && !message.includes('allowed fields:')) {
          const unknown = unknownFieldMessage('input', extra.keys, extra.object)
          message = message ? `${unknown}; ${message}` : unknown
        }
        if (!options.deferErrors) return { issues: [{ message }] }
        const marker = {}
        INVALID.set(marker, message)
        return { value: marker }
      },
    },
  })
  return result
}
