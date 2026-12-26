import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { Operation } from '../operations/index.js'
import {
  interpretRead,
  isInputRefusal,
  withCorrectedCall,
} from './corrections.js'
import {
  BATCH_TOO_LARGE,
  REF_NOT_SUPPORTED,
  notFound,
  readAs,
  readFirstLine,
} from './messages.js'
import {
  UNKNOWN_FIELDS_LINE,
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
/** Longest piece of a Docs page one detail read returns. */
export const DOCS_PAGE_PART_CHARS = 12_000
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
const OWN_TEXT_OPERATIONS = new Set([
  'metric.get',
  'metric.list',
  'docs_page.search',
  'session.live',
  // Its line per Run says where the Run stands; the generic line does not.
  'run.list',
])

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

type PartedOperation = 'brief.get' | 'docs_page.get'

const PARTED_BODY: Record<
  PartedOperation,
  { maxChars: number; cutAtHeading: boolean }
> = {
  'brief.get': { maxChars: BODY_PART_CHARS, cutAtHeading: false },
  'docs_page.get': { maxChars: DOCS_PAGE_PART_CHARS, cutAtHeading: true },
}

/** The end of one detail part; a Docs page cut prefers a Markdown heading. */
function partEnd(
  body: string,
  offset: number,
  maxChars: number,
  cutAtHeading: boolean
): number {
  const hardEnd = Math.min(offset + maxChars, body.length)
  if (!cutAtHeading || hardEnd >= body.length) return hardEnd
  const heading = /\n#{1,6} /g
  const minCut = offset + Math.floor(maxChars / 2)
  let cut = hardEnd
  heading.lastIndex = offset
  let match: RegExpExecArray | null
  while ((match = heading.exec(body)) !== null) {
    const lineStart = match.index + 1
    if (lineStart > hardEnd) break
    if (lineStart > offset && lineStart >= minCut) cut = lineStart
  }
  return cut
}

/** One part of a long body, from the offset the cursor names. */
function bodyPart(
  opId: PartedOperation,
  result: CallToolResult,
  offset: number
): CallToolResult {
  if (result.isError) return result
  const structured = result.structuredContent as Json | undefined
  if (!structured) return result
  const brief = structured.brief as Json | undefined
  const body = opId === 'brief.get' ? brief?.bodyMarkdown : structured.markdown
  if (typeof body !== 'string') return result
  const { maxChars, cutAtHeading } = PARTED_BODY[opId]
  if (offset === 0 && body.length <= maxChars) return result
  const end = partEnd(body, offset, maxChars, cutAtHeading)
  const part = body.slice(offset, end)
  const cursor = end < body.length ? String(end) : undefined
  const [first, ...rest] = result.content ?? []
  if (opId === 'brief.get')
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
        brief: { ...brief, bodyMarkdown: part },
        ...(cursor ? { nextCursor: cursor } : {}),
      },
    }
  const section = structured.section as Json | undefined
  const sectionKey = typeof section?.key === 'string' ? section.key : undefined
  const sections = structured.sections as Json | undefined
  const currentSection =
    sectionKey && sections ? sections[sectionKey] : undefined
  const nextSections =
    sectionKey &&
    sections &&
    currentSection &&
    typeof currentSection === 'object'
      ? {
          ...sections,
          [sectionKey]: { ...(currentSection as Json), markdown: part },
        }
      : sections
  return {
    ...result,
    content: [
      {
        type: 'text',
        text: cursor
          ? `${part}\nMore: call again with cursor "${cursor}".`
          : part,
      },
      ...rest,
    ],
    structuredContent: {
      ...structured,
      markdown: part,
      ...(nextSections ? { sections: nextSections } : {}),
      ...(cursor ? { nextCursor: cursor } : {}),
    },
  }
}

/** Field selection rebuilds the text and data, so add a part's cursor again. */
function keepCursor(
  projected: CallToolResult,
  whole: CallToolResult
): CallToolResult {
  const cursor = (whole.structuredContent as Json | undefined)?.nextCursor
  const [first, ...rest] = projected.content ?? []
  if (typeof cursor !== 'string' || first?.type !== 'text') return projected
  return {
    ...projected,
    content: [
      {
        type: 'text',
        text: `${first.text}\nMore: call again with cursor "${cursor}".`,
      },
      ...rest,
    ],
    structuredContent: {
      ...(projected.structuredContent as Json),
      nextCursor: cursor,
    },
  }
}

/** Summary of a Docs page: its headings and text length, without the text. */
function docsPageSummary(result: CallToolResult): CallToolResult {
  if (result.isError) return result
  const structured = result.structuredContent as Json | undefined
  if (!structured || typeof structured.markdown !== 'string') return result
  const headings = Array.isArray(structured.headings)
    ? (structured.headings as Json[])
        .filter(
          (entry) => entry && typeof entry === 'object' && !Array.isArray(entry)
        )
        .map((entry) => ({ key: entry.key, title: entry.title }))
    : []
  const textLength =
    typeof structured.textLength === 'number'
      ? structured.textLength
      : structured.markdown.length
  const summary = {
    key: structured.key,
    title: structured.title,
    kind: structured.kind,
    path: structured.path,
    status: structured.status,
    updatedAt: structured.updatedAt,
    draft: structured.draft === true,
    headings,
    textLength,
  }
  const lines = [
    `${summary.key} — ${summary.title} (${summary.kind}, ${summary.status})`,
    `path: ${summary.path}`,
    `updatedAt: ${summary.updatedAt}`,
    `textLength: ${summary.textLength}`,
    `draft: ${summary.draft}`,
    'headings:',
    ...(headings.length
      ? headings.map((entry) => `- ${entry.key} — ${entry.title}`)
      : ['(none)']),
  ]
  const [, ...rest] = result.content ?? []
  return {
    ...result,
    content: [{ type: 'text', text: lines.join('\n') }, ...rest],
    structuredContent: summary,
  }
}

/**
 * The `projects_read` handler. A call with one meaning runs as that, and the
 * first line says so; a refused one carries the call that works.
 */
export async function handleRead(
  deps: GatewayDeps,
  args: ReadArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  const intent = await interpretRead(deps, args)
  const { resource, action = 'get' } = intent.args
  if (intent.refused)
    return withFirstLine(
      intent.refused,
      readFirstLine(resource, action, { count: 0 })
    )
  let ran = true
  const result = await runRead(deps, intent.args, extra, (failed) => {
    if (isInputRefusal(failed)) ran = false
    return withCorrectedCall(failed, 'projects_read', args, intent.replaced)
  })
  const [first, ...rest] = result.content ?? []
  // A refused input ran nothing, so it has nothing to report as read.
  if (!intent.changed || !ran || first?.type !== 'text') return result
  return {
    ...result,
    content: [
      {
        type: 'text',
        text: `${readAs(resource, action, intent.changed)}${first.text}`,
      },
      ...rest,
    ],
  }
}

/** A read as it stands; `correct` adds the corrected call to an input refusal. */
async function runRead(
  deps: GatewayDeps,
  args: ReadArgs,
  extra: ServerContext,
  correct: (result: CallToolResult) => Promise<CallToolResult>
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
  // A Brief and a Docs page are one record, so their cursor is an offset into the body.
  const parted =
    op.id === 'brief.get' || op.id === 'docs_page.get' ? op.id : undefined
  const inParts = parted !== undefined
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
  const projection: Projection = {
    view,
    ...(args.fields ? { fields: args.fields } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(isList ? { rows: op.resource } : { record: op.resource }),
  }
  const sectionField =
    op.id === 'docs_page.get' && args.fields
      ? args.fields.find((field) => field.startsWith('sections.'))
      : undefined
  if (sectionField && input.section === undefined) {
    const key = sectionField.slice('sections.'.length)
    if (key) input.section = key
  }
  const docsSection =
    op.id === 'docs_page.get' &&
    typeof input.section === 'string' &&
    input.section.trim().length > 0
  // A Docs section is text in any view, so a long one is always read in parts.
  const part = (result: CallToolResult) =>
    parted && (view === 'detail' || docsSection)
      ? bodyPart(parted, result, offset)
      : result
  const project = (result: CallToolResult): CallToolResult => {
    if (op.id === 'docs_page.get' && !args.fields?.length) {
      if (view === 'detail' || docsSection) return part(result)
      return docsPageSummary(result)
    }
    if (OWN_TEXT_OPERATIONS.has(op.id) && !args.fields?.length) return result
    const whole = part(result)
    const projected = projectResult(whole, projection)
    return docsSection ? keepCursor(projected, whole) : projected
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
      const projected = project(result)
      // Every requested field was unknown.
      if (projected.isError)
        return {
          ref,
          ok: false as const,
          text: bodyOf(projected),
          result: projected,
        }
      return { ref, ok: true as const, result: projected }
    })
    // Every ref takes the same filter, so one refusal answers for all.
    const invalid = outcomes.find((o) => !o.ok && isInputRefusal(o.result))
    if (invalid)
      return withFirstLine(
        await correct(invalid.result),
        readFirstLine(args.resource, action, { count: 0 })
      )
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
      withNotAuthorizedText(await correct(raw), action, args.resource),
      readFirstLine(args.resource, action, { count: 0 })
    )
  const projected = project(raw)
  if (projected.isError)
    return withFirstLine(
      projected,
      readFirstLine(args.resource, action, { count: 0 })
    )
  // Changes cannot be continued: past the limit the list is read again.
  const unpaged = op.id === 'session.live' && input.since !== undefined
  const cursor =
    paging.cursor && !unpaged ? nextCursorOf(raw.structuredContent) : undefined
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
        // The note on unknown fields stays the last line.
        const lines = body ? body.split('\n') : []
        const at = lines.at(-1)?.startsWith(UNKNOWN_FIELDS_LINE)
          ? -1
          : lines.length
        lines.splice(at, 0, cursorLine)
        nextContent = [{ type: 'text', text: lines.join('\n') }, ...rest]
      }
    }
    result = {
      ...projected,
      content: nextContent,
      structuredContent: nextStructured,
    }
  }
  const matches = (raw.structuredContent as Json | undefined)?.matches
  return withFirstLine(
    result,
    readFirstLine(args.resource, action, {
      count:
        op.id === 'docs_page.search' && Array.isArray(matches)
          ? matches.length
          : recordCount(raw.structuredContent, projected),
    })
  )
}

export function registerReadTool(server: McpServer, deps: GatewayDeps) {
  return registerGatewayTool(server, READ_TOOL, (args, extra) =>
    handleRead(deps, args, extra)
  )
}
