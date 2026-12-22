import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { Operation } from '../operations/index.js'
import {
  BATCH_TOO_LARGE,
  ISSUE_SEARCH_NEEDS_TEXT,
  REF_NOT_SUPPORTED,
  notFound,
  readFirstLine,
} from './messages.js'
import {
  projectResult,
  recordCount,
  withFirstLine,
  type Projection,
} from './projection.js'
import {
  gatewayError,
  isNotFoundOrForbidden,
  resolveOperation,
  withNotAuthorizedText,
} from './resolve.js'
import {
  looseObject,
  registerGatewayTool,
  type GatewayDeps,
} from './tool-definition.js'

const MAX_REFS = 25
const REF_CONCURRENCY = 5
const DEFAULT_LIMIT = 10
const LIST_ACTIONS = new Set(['list', 'search', 'history'])

export const readInputSchema = z.strictObject({
  resource: z
    .string()
    .describe(
      'Record kind, e.g. issue, goal, plan, decision, run, brief, execution_report, guidance, release.'
    ),
  action: z
    .enum(['get', 'list', 'search', 'history'])
    .describe('Default get.')
    .optional(),
  refs: z
    .array(z.string())
    .max(MAX_REFS)
    .describe('Keys, IDs or slugs, e.g. PROJ-12, iss_..., projects/process.')
    .optional(),
  filter: looseObject(
    'List or search filters; see projects_describe.'
  ).optional(),
  fields: z.array(z.string()).describe('Return only these fields.').optional(),
  view: z.enum(['summary', 'detail']).describe('Default summary.').optional(),
  cursor: z.string().optional(),
  limit: z.number().int().min(1).max(50).describe('Default 10.').optional(),
})

export const READ_TOOL = {
  name: 'projects_read',
  title: 'Read records',
  description:
    'Read 876 records of any kind. Pass refs to get several at once, or a filter to list or search. projects_describe lists resources, actions and filters.',
  annotations: {
    title: 'Read records',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: readInputSchema,
  // Operations such as issue.get_brief and report.get_work are reads whose
  // action is not one of the four advertised; accept them at runtime.
  relaxEnum: { key: 'action', placeholder: 'get' },
} as const

export type ReadArgs = z.infer<typeof readInputSchema>

/** How an operation names its paging inputs. */
export function pagingFor(op: Operation): {
  cursor?: string
  limit?: string
} {
  const keys = Object.keys(op.inputSchema.shape)
  const cursor = [
    'cursor',
    'startingAfter',
    'starting_after',
    'after',
    'membersStartingAfter',
  ].find((key) => keys.includes(key))
  return {
    ...(cursor ? { cursor } : {}),
    ...(keys.includes('limit') ? { limit: 'limit' } : {}),
  }
}

type Json = Record<string, unknown>

/** Operations that take every ref in one call, by the input field they fill. */
const BATCH_REF_PARAMS: Readonly<Record<string, string>> = {
  'metric.get': 'keys',
}

/** Operations whose own text is already compact; summary view keeps it. */
const OWN_TEXT_OPERATIONS = new Set(['metric.get', 'metric.list'])

/** The cursor to continue a list: an explicit nextCursor, or the last record's id when more remain. */
function nextCursorOf(structured: unknown): string | undefined {
  if (typeof structured !== 'object' || structured === null) return undefined
  const value = structured as Json
  if (typeof value.nextCursor === 'string' && value.nextCursor.trim())
    return value.nextCursor.trim()
  if (
    typeof value.nextStartingAfter === 'string' &&
    value.nextStartingAfter.trim()
  )
    return value.nextStartingAfter.trim()
  if (value.hasMore !== true && value.has_more !== true) return undefined
  for (const child of Object.values(value)) {
    if (!Array.isArray(child) || child.length === 0) continue
    const last = child[child.length - 1] as Json | undefined
    if (last && typeof last.id === 'string') return last.id
  }
  return undefined
}

async function mapLimit<T, R>(
  items: readonly T[],
  concurrency: number,
  run: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await run(items[index]!, index)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, worker)
  )
  return results
}

const bodyOf = (result: CallToolResult): string => {
  const first = (result.content ?? [])[0]
  return first && first.type === 'text' ? first.text : ''
}

/** Say how to read the next page, in the text and the structured result. */
function withCursor(
  projected: CallToolResult,
  cursor: string,
  view: 'summary' | 'detail'
): CallToolResult {
  const structured = projected.structuredContent as Json | undefined
  let content = projected.content
  if (view === 'summary') {
    const [first, ...rest] = content ?? []
    const body = first && first.type === 'text' ? first.text : ''
    const line = `More: call again with cursor "${cursor}".`
    if (!body.includes(cursor))
      content = [
        { type: 'text', text: body ? `${body}\n${line}` : line },
        ...rest,
      ]
  }
  return {
    ...projected,
    content,
    structuredContent:
      structured?.nextCursor === cursor
        ? structured
        : { ...(structured ?? {}), nextCursor: cursor },
  }
}

/** The `projects_read` handler. */
export async function handleRead(
  deps: GatewayDeps,
  args: ReadArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  const action = args.action ?? 'get'
  let filter = (args.filter ?? {}) as Json
  // Issues are searched with the list's text filter.
  const searchesIssues = args.resource === 'issue' && action === 'search'
  if (searchesIssues) {
    const { q, query, ...rest } = filter
    const text = q ?? query
    if (typeof text !== 'string' || !text.trim())
      return withFirstLine(
        gatewayError('validation/invalid-arguments', ISSUE_SEARCH_NEEDS_TEXT),
        readFirstLine(args.resource, action, { count: 0 })
      )
    filter = { ...rest, q: text }
  }
  const resolved = await resolveOperation(
    deps,
    'read',
    args.resource,
    searchesIssues ? 'list' : action,
    extra
  )
  if ('result' in resolved)
    return withFirstLine(
      resolved.result,
      readFirstLine(args.resource, action, { count: 0 })
    )
  const { op } = resolved
  const paging = pagingFor(op)
  const isList = action !== 'get'
  const limit = args.limit ?? (isList ? DEFAULT_LIMIT : undefined)
  const input: Json = { ...filter }
  if (limit !== undefined && paging.limit) input[paging.limit] = limit
  if (args.cursor !== undefined) {
    const trimmedCursor = args.cursor.trim()
    if (!trimmedCursor)
      return withFirstLine(
        gatewayError(
          'validation/invalid-arguments',
          'Invalid cursor: cursor must be a non-empty string.'
        ),
        readFirstLine(args.resource, action, { count: 0 })
      )
    if (!paging.cursor)
      return withFirstLine(
        gatewayError(
          'validation/invalid-arguments',
          `Invalid cursor: ${op.id} does not support cursor pagination.`
        ),
        readFirstLine(args.resource, action, { count: 0 })
      )
    input[paging.cursor] = trimmedCursor
  }
  const projection: Projection = {
    view: args.view ?? 'summary',
    ...(args.fields ? { fields: args.fields } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(LIST_ACTIONS.has(action) ? { list: true } : {}),
  }
  const batchParam = BATCH_REF_PARAMS[op.id]
  if (batchParam && args.refs?.length) input[batchParam] = args.refs
  if (!batchParam && args.refs?.length) {
    if (args.refs.length > MAX_REFS)
      return withFirstLine(
        gatewayError('validation/batch-too-large', BATCH_TOO_LARGE),
        readFirstLine(args.resource, action, { count: 0 })
      )
    if (!op.refParam)
      return withFirstLine(
        gatewayError('validation/refs-not-supported', REF_NOT_SUPPORTED),
        readFirstLine(args.resource, action, { count: 0 })
      )
    const refParam = op.refParam
    const outcomes = await mapLimit(args.refs, REF_CONCURRENCY, async (ref) => {
      const result = await deps.registry.dispatch(
        op.id,
        { ...input, [refParam]: ref },
        extra
      )
      if (isNotFoundOrForbidden(result))
        return { ref, ok: false as const, text: notFound(ref), result }
      if (result.isError)
        return {
          ref,
          ok: false as const,
          text: bodyOf(
            withNotAuthorizedText(result, action, args.resource, ref)
          ),
          result,
        }
      const projected = projectResult(result, projection)
      const next = paging.cursor
        ? nextCursorOf(result.structuredContent)
        : undefined
      return {
        ref,
        ok: true as const,
        result: next
          ? withCursor(projected, next, args.view ?? 'summary')
          : projected,
      }
    })
    if (outcomes.length === 1) {
      const only = outcomes[0]!
      if (!only.ok)
        return withFirstLine(
          {
            ...only.result,
            content: [
              { type: 'text', text: only.text },
              ...(only.result.content ?? []).slice(1),
            ],
          },
          readFirstLine(args.resource, action, { ref: only.ref })
        )
      return withFirstLine(
        only.result,
        readFirstLine(args.resource, action, { ref: only.ref })
      )
    }
    const okCount = outcomes.filter((o) => o.ok).length
    const appended = outcomes.flatMap((o) =>
      o.ok ? (o.result.content ?? []).slice(1) : []
    )
    return withFirstLine(
      {
        ...(okCount === 0 ? { isError: true } : {}),
        content: [
          {
            type: 'text',
            text: outcomes
              .map((o) => (o.ok ? bodyOf(o.result) : o.text))
              .join('\n'),
          },
          ...appended,
        ],
        structuredContent: {
          records: outcomes.map((o) =>
            o.ok
              ? { ref: o.ref, ok: true, data: o.result.structuredContent }
              : { ref: o.ref, ok: false, error: o.text }
          ),
        },
      },
      readFirstLine(args.resource, action, { count: okCount })
    )
  }

  const raw = await deps.registry.dispatch(op.id, input, extra)
  if (raw.isError)
    return withFirstLine(
      withNotAuthorizedText(raw, action, args.resource),
      readFirstLine(args.resource, action, { count: 0 })
    )
  const projected =
    OWN_TEXT_OPERATIONS.has(op.id) && !args.fields?.length
      ? raw
      : projectResult(raw, projection)
  const cursor = paging.cursor ? nextCursorOf(raw.structuredContent) : undefined
  const result = cursor
    ? withCursor(projected, cursor, args.view ?? 'summary')
    : projected
  return withFirstLine(
    result,
    readFirstLine(args.resource, action, {
      count: recordCount(raw.structuredContent, projected),
    })
  )
}

export function registerReadTool(server: McpServer, deps: GatewayDeps) {
  return registerGatewayTool(server, READ_TOOL, (args, extra) =>
    handleRead(deps, args, extra)
  )
}
