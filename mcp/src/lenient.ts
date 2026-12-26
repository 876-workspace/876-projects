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

/** Edits between two names; swapping two neighbours counts as one. */
function distance(a: string, b: string): number {
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(
        last[j]! + 1,
        row[j - 1]! + 1,
        last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        cost = Math.min(cost, before[j - 2]! + 1)
      row.push(cost)
    }
    before = last
    last = row
  }
  return last[b.length]!
}

/** The names, the closest to `name` first. */
export function rankNames(name: string, names: readonly string[]): string[] {
  const bare = squash(name.slice(0, 80))
  const score = (other: string) => {
    const target = squash(other)
    return distance(bare, target) / Math.max(bare.length, target.length, 1)
  }
  return names
    .map((value) => ({ value, score: score(value) }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.value)
}

export const MAX_LISTED = 12

/** `a, b, c, and 9 more`: at most `max` names, in the order given. */
export function cappedList(
  values: readonly string[],
  max: number = MAX_LISTED
): string {
  const shown = values.slice(0, max).join(', ')
  return values.length > max
    ? `${shown}, and ${values.length - max} more`
    : shown
}

/** The allowed fields an unknown one may mean; more than one is ambiguous. */
export function nearFields(
  unknown: string,
  allowed: readonly string[]
): string[] {
  const renamed = REFERENCE_NAMES[unknown]
  if (renamed && allowed.includes(renamed)) return [renamed]
  const bare = squash(unknown)
  const same = allowed.filter((field) => squash(field) === bare)
  if (same.length || bare.length < 3 || bare.length > 80) return same
  const prefixed = allowed.filter(
    (field) =>
      squash(field).length > 2 &&
      (bare.startsWith(squash(field)) || squash(field).startsWith(bare))
  )
  if (prefixed.length || bare.length < 4) return prefixed
  return allowed.filter((field) => distance(bare, squash(field)) === 1)
}

/** The allowed field an unknown one most likely means, if any. */
export function closestField(
  unknown: string,
  allowed: readonly string[]
): string | undefined {
  return nearFields(unknown, allowed)[0]
}

/** Whether a value under this name must not be repeated in an answer. */
export function isSecretName(name: string, value: unknown): boolean {
  if (/secret|token|password/i.test(name)) return true
  return /key/i.test(name) && typeof value === 'string' && value.length > 20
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

/** One thing wrong with an input, at a path inside it. */
export type InputProblem =
  | {
      kind: 'unknown'
      /** The object that holds the name. */
      at: PropertyKey[]
      name: string
      near: string[]
      allowed: string[]
      /** Names already sent in the same object. */
      sent: string[]
    }
  | { kind: 'missing' | 'invalid'; at: PropertyKey[]; line: string }

type Unknown = Extract<InputProblem, { kind: 'unknown' }>

const brief = (name: string) =>
  name.length > 40 ? `${name.slice(0, 39)}…` : name

function unknownProblems(
  at: PropertyKey[],
  keys: readonly string[],
  object: z.ZodObject | undefined,
  value: unknown
): Unknown[] {
  const allowed = object instanceof z.ZodObject ? Object.keys(object.shape) : []
  const sent =
    value && typeof value === 'object' ? Object.keys(value as object) : []
  return keys.map((name) => ({
    kind: 'unknown',
    at,
    name,
    near: nearFields(name, allowed),
    allowed,
    sent,
  }))
}

/** The lines for the unknown names of one object. */
function unknownFieldLines(
  unknown: readonly Unknown[],
  maxListed: number
): string[] {
  const lines: string[] = []
  const tick = (name: string) => `\`${brief(name)}\``
  const targets = new Map<string, string[]>()
  const none: Unknown[] = []
  for (const problem of unknown) {
    if (problem.near.length === 1) {
      const to = problem.near[0]!
      targets.set(to, [...(targets.get(to) ?? []), problem.name])
    } else if (problem.near.length)
      lines.push(
        `Unknown field ${tick(problem.name)}; use one of ${cappedList(problem.near, maxListed)}`
      )
    else none.push(problem)
  }
  for (const [to, names] of targets) {
    if (unknown[0]!.sent.includes(to))
      lines.push(
        `Unknown field ${names.map(tick).join(', ')}; \`${to}\` is already sent, send one`
      )
    else if (names.length > 1)
      lines.push(
        `Unknown fields ${names.map(tick).join(', ')} all mean \`${to}\`; send one`
      )
    else lines.push(`Unknown field ${tick(names[0]!)}; use \`${to}\``)
  }
  if (none.length) {
    const { at, allowed, name } = none[0]!
    const listed = cappedList(
      rankNames(name, allowed).map((key) =>
        key === 'q' ? 'q (search field)' : key
      ),
      maxListed
    )
    const names = none.map((problem) => brief(problem.name))
    lines.push(
      `${at.map(String).join('.') || 'input'}: unknown field ${cappedList(names, 5)}; allowed fields: ${listed || 'none'}, e.g. remove ${names[0]}`
    )
  }
  return lines
}

/** One line for each problem; unknown names of one object are grouped. */
export function problemLines(
  problems: readonly InputProblem[],
  maxListed: number = MAX_LISTED
): string[] {
  const objects = new Map<string, Unknown[]>()
  const rest: string[] = []
  for (const problem of problems) {
    if (problem.kind !== 'unknown') rest.push(problem.line)
    else {
      const key = JSON.stringify(problem.at.map(String))
      objects.set(key, [...(objects.get(key) ?? []), problem])
    }
  }
  return [
    ...[...objects.values()].flatMap((unknown) =>
      unknownFieldLines(unknown, maxListed)
    ),
    ...rest,
  ]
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

function issueProblem(
  issue: z.core.$ZodIssue,
  schema: z.ZodType | undefined,
  input: unknown
): InputProblem {
  const path = issue.path.map(String).join('.') || 'input'
  const field = schema ? schemaAt(schema, issue.path) : undefined
  const value = valueAt(input, issue.path)
  const secret = issue.path.some((key) => isSecretName(String(key), value))
  const got =
    input === undefined
      ? ''
      : `, got ${secret && value !== undefined ? '<value>' : describeValue(value)}`
  const problem = (line: string): InputProblem => ({
    kind: input !== undefined && value === undefined ? 'missing' : 'invalid',
    at: [...issue.path],
    line,
  })
  if (issue.code === 'invalid_value') {
    const values = issue.values.map(String)
    const eg = JSON.stringify(issue.values[Math.min(1, values.length - 1)])
    const listed =
      values.length > MAX_LISTED && typeof value === 'string'
        ? rankNames(value, values)
        : values
    return problem(
      `${path}: accepted values: ${cappedList(listed)}, e.g. ${eg}${got}`
    )
  }
  if (issue.code === 'invalid_type') {
    const expected = issue.expected === 'int' ? 'integer' : issue.expected
    return problem(
      `${path}: expected ${expected}, e.g. ${example(field, issue.expected)}${got}`
    )
  }
  const message = issue.message.replace(/\n/g, ' ')
  return problem(
    `${path}: expected a valid value (${message}), e.g. ${example(field)}`
  )
}

/**
 * Everything wrong with an input: its invalid fields and its unknown names.
 * `extra` holds names a plain object would drop without an issue.
 */
export function inputProblems(
  error: z.ZodError | undefined,
  schema?: z.ZodType,
  input?: unknown,
  extra?: { keys: string[]; object: z.ZodObject }
): InputProblem[] {
  const problems: InputProblem[] = (error?.issues ?? []).flatMap((issue) => {
    if (issue.code !== 'unrecognized_keys')
      return [issueProblem(issue, schema, input)]
    const field = schema ? schemaAt(schema, issue.path) : undefined
    const object = unwrapSchema(issue.path.length ? field : schema)
    return unknownProblems(
      [...issue.path],
      issue.keys,
      object instanceof z.ZodObject ? object : undefined,
      valueAt(input, issue.path)
    )
  })
  if (
    !extra ||
    problems.some((problem) => problem.kind === 'unknown' && !problem.at.length)
  )
    return problems
  return [...unknownProblems([], extra.keys, extra.object, input), ...problems]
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
  return problemLines(inputProblems(error, schema, input)).join('; ')
}

const COERCED = new WeakMap<object, Coercions>()
const INVALID = new WeakMap<object, string>()
const FAILED = new WeakMap<object, FailedInput>()

/** An input that was refused: as normalized, and what is wrong with it. */
export type FailedInput = { input: unknown; problems: InputProblem[] }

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
/** The same deferred failure, one problem at a time. */
export const deferredInputProblems = (
  value: unknown
): FailedInput | undefined =>
  value && typeof value === 'object' ? FAILED.get(value) : undefined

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
        const problems = inputProblems(
          parsed.success ? undefined : parsed.error,
          schema,
          normalized,
          extra
        )
        const message = problemLines(problems).join('; ')
        if (!options.deferErrors) return { issues: [{ message }] }
        const marker = {}
        INVALID.set(marker, message)
        FAILED.set(marker, { input: normalized, problems })
        return { value: marker }
      },
    },
  })
  return result
}
