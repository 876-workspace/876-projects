/**
 * What 876 corrects in a refused call (D03), and the answer of a refusal: the
 * problems, then the corrected call or where to read the shape. A call runs
 * when only one meaning is possible and nothing that was sent is lost. For a
 * write those cases are few and named: `itemInput` below and `alsoNamed` in
 * tool-definition.ts. Field names inside a write are never guessed.
 */
import type { CallToolResult } from '@modelcontextprotocol/server'

import {
  deferredInputProblems,
  isSecretName,
  MAX_LISTED,
  problemLines,
  type FailedInput,
  type InputProblem,
} from '../lenient.js'
import type { Operation } from '../operations/types.js'
import { toolPolicyDenial } from '../tool-authorization.js'
import { ANSWER_LIMITS } from './limits.js'
import {
  REF_NOT_SUPPORTED,
  REVISION_NOT_SUPPORTED,
  limitSentTwice,
  moreProblems,
  refNotUsedByCreate,
  refSentTwice,
  shapeLine,
  tryLine,
} from './messages.js'
import type { ReadArgs } from './read.js'
import { operationId, type GatewayDeps } from './tool-definition.js'

export type CorrectedTool =
  'projects_read' | 'projects_write' | 'projects_workflow'

export type CorrectedCall = {
  tool: CorrectedTool
  arguments: Record<string, unknown>
}

type Path = readonly PropertyKey[]

/** One change to what was sent, or the reason there can be none. */
export type CallProblem =
  | { kind: 'unknown'; at: Path; name: string; near: readonly string[] }
  | { kind: 'replace'; at: Path; value: unknown }
  | { kind: 'missing'; at: Path; name: string }
  | { kind: 'other' }

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The object or list that holds the last part of a path, made when missing. */
function parentOf(root: Json, at: Path): Json {
  let current = root
  for (const [index, key] of at.slice(0, -1).entries()) {
    const next = current[key as string]
    if (!next || typeof next !== 'object')
      current[key as string] = typeof at[index + 1] === 'number' ? [] : {}
    current = current[key as string] as Json
  }
  return current
}

/**
 * What was sent, with only the changes the problems allow. Undefined when one
 * problem has no single answer.
 */
export function correctedCall(
  tool: CorrectedTool,
  args: Json,
  problems: readonly CallProblem[]
): CorrectedCall | undefined {
  const next = structuredClone(args)
  // Renames go first: one may supply a name that is also reported missing.
  const ordered = [...problems].sort(
    (a, b) => Number(b.kind === 'unknown') - Number(a.kind === 'unknown')
  )
  for (const problem of ordered) {
    if (problem.kind === 'other') return undefined
    if (problem.kind === 'unknown') {
      const at = [...problem.at, problem.name]
      const parent = parentOf(next, at)
      const value = parent[problem.name]
      const [to, ...others] = problem.near
      if (to === undefined) {
        if (tool !== 'projects_read') return undefined
      } else if (others.length || to in parent) return undefined
      else parent[to] = value
      delete parent[problem.name]
      continue
    }
    const key = problem.at.at(-1) as string
    const parent = parentOf(next, problem.at)
    if (problem.kind === 'replace') parent[key] = problem.value
    else if (!(key in parent)) parent[key] = `<${problem.name}>`
  }
  if (isObject(next.filter) && !Object.keys(next.filter).length)
    delete next.filter
  return { tool, arguments: next }
}

const MAX_VALUE = 80

/** Long values are cut and secret values replaced before they are repeated. */
function shown(value: unknown, max: number, name = ''): unknown {
  if (value !== undefined && isSecretName(name, value)) return '<value>'
  if (typeof value === 'string')
    return value.length > max ? `${value.slice(0, max - 1)}…` : value
  if (Array.isArray(value)) return value.map((item) => shown(item, max, name))
  if (isObject(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, shown(child, max, key)])
    )
  return value
}

const MAX_LINES = 5
const MAX_LINE = 240
/** Left for the first line a gateway tool puts before the refusal. */
const FIRST_LINE_ROOM = 90

const clip = (line: string, max: number) =>
  line.length > max ? `${line.slice(0, max - 1)}…` : line

/**
 * A refused call, at most 600 characters as text and as data: at most five
 * problem lines, then the corrected call or the shape line.
 */
export function refusal(
  code: string,
  options: {
    /** The problem lines, with lists of at most `maxListed` names. */
    lines: (maxListed: number) => readonly string[]
    call?: CorrectedCall
    shape: { resource?: string; action?: string }
  }
): CallToolResult {
  const build = (maxListed: number, maxValue: number, maxLine: number) => {
    const all = options.lines(maxListed)
    const problems = (
      all.length > MAX_LINES
        ? [...all.slice(0, MAX_LINES - 1), moreProblems(all.length - 4)]
        : all
    ).map((line) => clip(line, maxLine))
    const call =
      options.call && maxValue
        ? {
            tool: options.call.tool,
            arguments: shown(options.call.arguments, maxValue) as Json,
          }
        : undefined
    const shape = shapeLine(options.shape)
    const text = [
      ...problems,
      call ? tryLine(call.tool, call.arguments) : shape,
    ].join('\n')
    const structuredContent = {
      error: {
        code,
        message: call ? problems.join('\n') : text,
        ...(call ? { try: call } : {}),
      },
    }
    return {
      isError: true,
      structuredContent,
      content: [{ type: 'text' as const, text }],
    }
  }
  const fits = (result: ReturnType<typeof build>) =>
    result.content[0]!.text.length <= ANSWER_LIMITS.error - FIRST_LINE_ROOM &&
    JSON.stringify(result.structuredContent).length <= ANSWER_LIMITS.error
  // The corrected call is worth more than a long list of names.
  const attempts: [number, number, number][] = [
    [MAX_LISTED, MAX_VALUE, MAX_LINE],
    [MAX_LISTED, 30, MAX_LINE],
    [6, 30, MAX_LINE],
    [3, 30, 160],
    [MAX_LISTED, 0, MAX_LINE],
    [6, 0, 160],
    [3, 0, 100],
  ]
  for (const attempt of attempts) {
    const result = build(...attempt)
    if (fits(result)) return result
  }
  return build(3, 0, 60)
}

/** The words agents use for a Goal, Issue or other list's text search. */
const SEARCH_NAMES: readonly string[] = ['q', 'query', 'text', 'search']

/** Read actions that mean another one, when the resource has no such action. */
export const READ_ACTIONS: Readonly<Record<string, 'list' | 'get'>> = {
  search: 'list',
  find: 'list',
  query: 'list',
  read: 'get',
  show: 'get',
  retrieve: 'get',
}

/** The published name of an operation's text search, when it has one. */
export function searchFieldOf(op: Operation): string | undefined {
  return ['q', 'search'].find((name) => name in op.inputSchema.shape)
}

/** In a list read, another word for the search field means the search field. */
function withSearchNames(
  op: Operation,
  problems: readonly InputProblem[]
): InputProblem[] {
  const field = searchFieldOf(op)
  if (op.route !== 'read' || op.action !== 'list' || !field)
    return [...problems]
  return problems.map((problem) =>
    problem.kind === 'unknown' &&
    !problem.at.length &&
    SEARCH_NAMES.includes(problem.name)
      ? { ...problem, near: [...new Set([field, ...problem.near])] }
      : problem
  )
}

/** Validate without running; the failure of the operation's schema, if any. */
export async function inputFailure(
  op: Operation,
  input: unknown
): Promise<FailedInput | { value: unknown; lines: string[] }> {
  const result = await op.inputSchema['~standard'].validate(input ?? {})
  if (result.issues)
    return {
      input,
      problems: withSearchNames(
        op,
        result.issues.map((issue) => {
          const at = (issue.path ?? []).map((part) =>
            typeof part === 'object' ? part.key : part
          )
          return {
            kind: 'invalid',
            at,
            line: `${at.map(String).join('.') || 'input'}: ${issue.message}`,
          }
        })
      ),
    }
  const failed = deferredInputProblems(result.value)
  return failed
    ? { input: failed.input, problems: withSearchNames(op, failed.problems) }
    : { value: result.value, lines: [] }
}

const shapeOf = (op: Operation) => ({
  resource: op.resource,
  action: op.action,
})

/** What a refusal was made from, so a gateway tool can add the corrected call. */
const REFUSED = new WeakMap<
  CallToolResult,
  { op: Operation; sent: unknown; failed: FailedInput }
>()

export const isInputRefusal = (result: CallToolResult): boolean =>
  REFUSED.has(result)

/** A missing name that renaming another one supplies is not a second problem. */
function withoutSupplied({ input, problems }: FailedInput): FailedInput {
  const supplied = new Set(
    problems.flatMap((problem) =>
      problem.kind === 'unknown' &&
      !problem.at.length &&
      problem.near.length === 1
        ? [problem.near[0]!]
        : []
    )
  )
  return {
    input,
    problems: problems.filter(
      (problem) =>
        problem.kind !== 'missing' ||
        problem.at.length !== 1 ||
        !supplied.has(String(problem.at[0]))
    ),
  }
}

/** The refusal of an input, before any corrected call. */
export function inputRefusal(
  op: Operation,
  sent: unknown,
  found: FailedInput
): CallToolResult {
  const failed = withoutSupplied(found)
  const result = refusal('validation/invalid-arguments', {
    lines: (max) => problemLines(failed.problems, max),
    shape: shapeOf(op),
  })
  REFUSED.set(result, { op, sent, failed })
  return result
}

export type WriteItem = {
  ref?: string
  input?: Json
  expectedRevision?: number
}

/** The names an Issue target may be sent under; the operation takes one. */
const ISSUE_TARGET_NAMES = ['ref', 'issue', 'issueId'] as const

/**
 * The field that `ref` of a write item fills. A create has no record to point
 * at yet, so there it fills only a field that is itself called `ref`.
 */
const refFieldOf = (op: Operation): string | undefined =>
  op.action === 'create'
    ? 'ref' in op.inputSchema.shape
      ? 'ref'
      : undefined
    : op.refParam

/** The input an operation gets for one write item, or why it cannot. */
export function itemInput(
  op: Operation,
  item: WriteItem
): { input: Json } | { error: string } {
  const input: Json = { ...item.input }
  if (item.ref !== undefined) {
    const field = refFieldOf(op)
    if (!field)
      return {
        error:
          op.action === 'create'
            ? refNotUsedByCreate(op.resource)
            : REF_NOT_SUPPORTED,
      }

    const sent =
      op.action === 'create'
        ? ISSUE_TARGET_NAMES.filter((name) => input[name] !== undefined)
        : []
    const other = sent.find((name) => input[name] !== item.ref)
    if (other) return { error: refSentTwice(item.ref, other, input[other]) }

    // Sent twice with one value: the input already names it.
    if (!sent.length) input[field] = item.ref
  }
  if (item.expectedRevision !== undefined) {
    if (!('expectedRevision' in op.inputSchema.shape))
      return { error: REVISION_NOT_SUPPORTED }
    input.expectedRevision = item.expectedRevision
  }
  return { input }
}

/** The input the operation gets from a gateway call. */
function operationInput(tool: CorrectedTool, op: Operation, args: Json): Json {
  if (tool === 'projects_workflow') return { ...(args.input as Json) }
  if (tool === 'projects_write') {
    const item = (args.items as WriteItem[])[0]!
    const prepared = itemInput(op, item)
    return 'input' in prepared ? prepared.input : { ...item.input }
  }
  const refs = args.refs as string[] | undefined
  return {
    ...(args.filter as Json),
    ...(refs?.length && op.refParam ? { [op.refParam]: refs[0] } : {}),
    ...(args.limit !== undefined && 'limit' in op.inputSchema.shape
      ? { limit: args.limit }
      : {}),
  }
}

/** Where a path of the operation's input sits in the gateway call. */
function inCall(
  tool: CorrectedTool,
  op: Operation,
  args: Json,
  at: Path
): PropertyKey[] {
  if (tool === 'projects_workflow') return ['input', ...at]
  const [head] = at
  if (tool === 'projects_write') {
    const item = (args.items as WriteItem[])[0]!
    if (
      at.length === 1 &&
      head === refFieldOf(op) &&
      (op.action !== 'create' || item.ref !== undefined) &&
      !(head! in (item.input ?? {}))
    )
      return ['items', 0, 'ref']
    if (head === 'expectedRevision' && item.expectedRevision !== undefined)
      return ['items', 0, 'expectedRevision']
    return ['items', 0, 'input', ...at]
  }
  if (head === 'limit' && args.limit !== undefined) return ['limit']
  if (head === op.refParam && (args.refs as string[] | undefined)?.length)
    return ['refs', 0, ...at.slice(1)]
  return ['filter', ...at]
}

const valueAt = (value: unknown, at: Path): unknown =>
  at.reduce<unknown>(
    (current, key) =>
      current && typeof current === 'object'
        ? (current as Record<PropertyKey, unknown>)[key]
        : undefined,
    value
  )

/** Text the schema reads as a number or a list is written as that. */
function conversions(sent: unknown, normalized: unknown, at: Path = []) {
  const found: { at: Path; value: unknown }[] = []
  if (
    typeof sent === 'string' &&
    (typeof normalized === 'number' || Array.isArray(normalized))
  )
    found.push({ at, value: normalized })
  else if (isObject(sent) && isObject(normalized))
    for (const key of Object.keys(sent))
      found.push(...conversions(sent[key], normalized[key], [...at, key]))
  return found
}

/**
 * Add the corrected call to an input refusal, when one passes the operation's
 * schema. Every other result is returned as it is: a caller who may not use an
 * operation never gets one.
 */
export async function withCorrectedCall(
  result: CallToolResult,
  tool: CorrectedTool,
  args: Json,
  replaced: readonly CallProblem[] = []
): Promise<CallToolResult> {
  const refused = REFUSED.get(result)
  if (!refused) return result
  const { op, sent, failed } = refused
  const problems: CallProblem[] = [
    ...replaced,
    // A value that stays wrong adds no change; the check below finds it.
    ...failed.problems.flatMap((problem): CallProblem[] => {
      if (problem.kind === 'unknown') {
        const at = inCall(tool, op, args, [...problem.at, problem.name])
        const { name, near } = problem
        return [{ kind: 'unknown', at: at.slice(0, -1), name, near }]
      }
      if (problem.kind !== 'missing' || !problem.at.length) return []
      const at = inCall(tool, op, args, problem.at)
      return [{ kind: 'missing', at, name: String(problem.at.at(-1)) }]
    }),
    ...conversions(sent, failed.input).map(({ at, value }): CallProblem => ({
      kind: 'replace',
      at: inCall(tool, op, args, at),
      value,
    })),
  ]
  const call = correctedCall(tool, args, problems)
  if (!call) return result
  const input = operationInput(tool, op, call.arguments)
  const checked = await inputFailure(op, input)
  if (
    'problems' in checked &&
    checked.problems.some(
      (problem) =>
        problem.kind === 'unknown' ||
        !/^<.+>$/.test(String(valueAt(input, problem.at)))
    )
  )
    return result
  return refusal('validation/invalid-arguments', {
    lines: (max) => problemLines(failed.problems, max),
    call,
    shape: shapeOf(op),
  })
}

/** A read as it will run, and what was changed to get there. */
export type ReadIntent = {
  args: ReadArgs
  /** Changes to the resource and action, for a corrected call. */
  replaced: CallProblem[]
  /** The names to report when something was corrected; else undefined. */
  changed?: string[]
  refused?: CallToolResult
}

const singulars = (resource: string) => [
  ...(resource.endsWith('ies') ? [`${resource.slice(0, -3)}y`] : []),
  ...(resource.endsWith('es') ? [resource.slice(0, -2)] : []),
  ...(resource.endsWith('s') ? [resource.slice(0, -1)] : []),
]

/** The resource and action meant; a real operation always wins. */
function meantOperation(deps: GatewayDeps, args: ReadArgs) {
  const sent = { resource: args.resource, action: args.action ?? 'get' }
  const get = (resource: string, action: string) =>
    deps.registry.get(operationId(resource, action))
  if (get(sent.resource, sent.action)) return sent
  const resource = deps.registry.byResource(sent.resource).length
    ? sent.resource
    : (singulars(sent.resource).find(
        (name) => deps.registry.byResource(name).length
      ) ?? sent.resource)
  if (get(resource, sent.action)) return { resource, action: sent.action }
  const meant = READ_ACTIONS[sent.action]
  const target = meant ? get(resource, meant) : undefined
  return target?.route === 'read' && (meant === 'get' || searchFieldOf(target))
    ? { resource, action: meant! }
    : { resource, action: sent.action }
}

/**
 * The filter with every unknown name renamed, when each has exactly one
 * meaning. Undefined when one does not: then nothing is renamed, and the
 * operation refuses the call as it was sent.
 */
async function meantFilter(op: Operation, args: ReadArgs) {
  const filter: Json = { ...args.filter }
  const changed: string[] = []
  const checked = await inputFailure(op, {
    ...filter,
    ...(args.refs?.length && op.refParam
      ? { [op.refParam]: args.refs[0] }
      : {}),
  })
  for (const problem of 'problems' in checked ? checked.problems : []) {
    if (problem.kind !== 'unknown' || problem.at.length) continue
    const [to, ...others] = problem.near
    if (!to || others.length || to in filter) return undefined
    filter[to] = filter[problem.name]
    delete filter[problem.name]
    changed.push(to)
  }
  // After the renames: the outer limit would overwrite one left in the filter.
  let limit = args.limit
  const inner = Number(filter.limit)
  if ('limit' in filter && Number.isInteger(inner) && inner > 0) {
    const capped = Math.min(inner, 50)
    if (limit !== undefined && limit !== capped) return undefined
    limit = capped
    delete filter.limit
    if (!changed.includes('limit')) changed.push('limit')
  }
  return { filter, limit, changed }
}

/** What a `projects_read` call means (D03). Only reads are run corrected. */
export async function interpretRead(
  deps: GatewayDeps,
  args: ReadArgs
): Promise<ReadIntent> {
  const { resource, action } = meantOperation(deps, args)
  const replaced: CallProblem[] = []
  if (resource !== args.resource)
    replaced.push({ kind: 'replace', at: ['resource'], value: resource })
  if (action !== (args.action ?? 'get'))
    replaced.push({ kind: 'replace', at: ['action'], value: action })
  const meant = replaced.length
    ? { ...args, resource, action: action as ReadArgs['action'] }
    : args
  const intent: ReadIntent = {
    args: meant,
    replaced,
    ...(replaced.length ? { changed: [] } : {}),
  }
  const op = deps.registry.get(operationId(resource, action))
  if (!op || op.route !== 'read') return intent
  // A caller who may not use the operation gets the refusal of a direct call.
  if (toolPolicyDenial(deps.config, op.registeredName))
    return { args: meant, replaced }
  const inner = meant.filter?.limit
  if (
    meant.limit !== undefined &&
    inner !== undefined &&
    Math.min(Number(inner), 50) !== meant.limit
  )
    return {
      ...intent,
      refused: refusal('validation/invalid-arguments', {
        lines: () => [limitSentTwice(meant.limit!, inner)],
        shape: shapeOf(op),
      }),
    }
  const fixed = await meantFilter(op, meant)
  if (!fixed?.changed.length) return intent
  return {
    args: {
      ...meant,
      filter: fixed.filter,
      ...(fixed.limit !== undefined ? { limit: fixed.limit } : {}),
    },
    replaced,
    changed: fixed.changed,
  }
}
