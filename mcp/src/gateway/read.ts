import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { Operation } from '../operations/index.js'
import {
  BATCH_TOO_LARGE,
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
/** Longest piece of a Brief body one detail read returns. */
export const BODY_PART_CHARS = 30_000
const REF_CONCURRENCY = 5
const DEFAULT_LIMIT = 10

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
  const cursor = ['cursor', 'startingAfter', 'starting_after', 'after'].find(
    (key) => keys.includes(key)
  )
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

/** One part of a long Brief body, from the offset the cursor names. */
function briefBodyPart(
  result: CallToolResult,
  offset: number
): CallToolResult {
  const structured = result.structuredContent as Json | undefined
  const brief = structured?.brief as Json | undefined
  const body = brief?.bodyMarkdown
  if (result.isError || typeof body !== 'string') return result
  if (offset === 0 && body.length <= BODY_PART_CHARS) return result
  const end = offset + BODY_PART_CHARS
  const cursor = end < body.length ? String(end) : undefined
  const [first, ...rest] = result.content ?? []
  return {
    ...result,
    content:
      cursor && first?.type === 'text'
        ? [
            {
              type: 'text',
              text: `${first.text}\nMore: call again with cursor "${cursor}".`,
            },
            ...rest,
          ]
        : result.content,
    structuredContent: {
      ...structured,
      brief: { ...brief, bodyMarkdown: body.slice(offset, end) },
      ...(cursor ? { nextCursor: cursor } : {}),
    },
  }
}

/** The `projects_read` handler. */
export async function handleRead(
  deps: GatewayDeps,
  args: ReadArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  const action = args.action ?? 'get'
  const resolved = await resolveOperation(
    deps,
    'read',
    args.resource,
    action,
    extra
  )
  if ('result' in resolved)
    return withFirstLine(
      resolved.result,
      readFirstLine(args.resource, action, { count: 0 })
    )
  const { op } = resolved
  const filter = (args.filter ?? {}) as Json
  const paging = pagingFor(op)
  const isList = action !== 'get'
  const limit = args.limit ?? (isList ? DEFAULT_LIMIT : undefined)
  const input: Json = { ...filter }
  // A Brief is one record, so its cursor is an offset into the body.
  const inParts = op.id === 'brief.get'
  let offset = 0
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
    if (inParts && /^\d+$/.test(trimmedCursor)) offset = Number(trimmedCursor)
    else if (!paging.cursor)
      return withFirstLine(
        gatewayError(
          'validation/invalid-arguments',
          `Invalid cursor: ${op.id} does not support cursor pagination.`
        ),
        readFirstLine(args.resource, action, { count: 0 })
      )
    else input[paging.cursor] = trimmedCursor
  }
  const view = offset > 0 ? 'detail' : (args.view ?? 'summary')
  const part = (result: CallToolResult) =>
    inParts && view === 'detail' ? briefBodyPart(result, offset) : result
  const projection: Projection = {
    view,
    ...(args.fields ? { fields: args.fields } : {}),
    ...(limit !== undefined ? { limit } : {}),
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
      return {
        ref,
        ok: true as const,
        result: projectResult(part(result), projection),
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
      : projectResult(part(raw), projection)
  const cursor = paging.cursor ? nextCursorOf(raw.structuredContent) : undefined
  let result: CallToolResult = projected
  if (cursor) {
    const summaryView = (args.view ?? 'summary') === 'summary'
    const currentStructured = projected.structuredContent as Json | undefined
    const nextStructured =
      currentStructured && currentStructured.nextCursor === cursor
        ? currentStructured
        : { ...(currentStructured ?? {}), nextCursor: cursor }
    let nextContent = projected.content
    if (summaryView) {
      const [first, ...rest] = projected.content ?? []
      const body = first && first.type === 'text' ? first.text : ''
      const cursorLine = `More: call again with cursor "${cursor}".`
      if (!body.includes(cursor)) {
        nextContent = [
          {
            type: 'text',
            text: body ? `${body}\n${cursorLine}` : cursorLine,
          },
          ...rest,
        ]
      }
    }
    result = {
      ...projected,
      content: nextContent,
      structuredContent: nextStructured,
    }
  }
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
