import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { Operation } from '../operations/index.js'
import { setCallProgress } from '../request-guard.js'
import { withCorrectedCall } from './corrections.js'
import {
  processIdempotencyStore,
  type IdempotencyStore,
} from './idempotency.js'
import {
  BATCH_TOO_LARGE,
  DRY_RUN_HEADER,
  DUPLICATE_IDEMPOTENCY_KEY,
  REF_NOT_SUPPORTED,
  REVISION_NOT_SUPPORTED,
  confirmRequired,
  mixedBatchHeader,
  mixedBatchLine,
  writeFirstLine,
} from './messages.js'
import { withFirstLine } from './projection.js'
import {
  errorMessage,
  gatewayError,
  isUnauthorized,
  resolveOperation,
  withNotAuthorizedText,
} from './resolve.js'
import {
  looseObject,
  plainInteger,
  registerGatewayTool,
  type GatewayDeps,
} from './tool-definition.js'

const MAX_ITEMS = 25
const RETRYABLE_ERROR_CODES = new Set([
  'projects/api-unavailable',
  'network/offline',
  'network/timeout',
  'mcp/tool-timeout',
])

/** Actions that cannot be undone and so need `confirm: true`. */
const CONFIRM_ACTIONS = new Set([
  'delete',
  'archive',
  'unlink',
  'supersede',
  'mark_duplicate',
  'cancel',
  'complete',
])

const writeItemSchema = z.strictObject({
  ref: z.string().describe('Target key or ID; omit for create.').optional(),
  input: looseObject('Fields for this action.'),
  expectedRevision: plainInteger(
    'Fail if the record changed since this revision.'
  ).optional(),
})

export const writeInputSchema = z.strictObject({
  resource: z
    .string()
    .describe(
      'Record kind, e.g. issue, issue_comment, decision, run_step, brief, verification.'
    ),
  action: z
    .string()
    .describe(
      'e.g. create, update, link, unlink, delete; see projects_describe.'
    ),
  items: z.array(writeItemSchema).min(1).max(MAX_ITEMS),
  idempotencyKey: z
    .string()
    .describe('Repeat with the same key to retry without writing twice.')
    .optional(),
  dryRun: z
    .boolean()
    .describe('Validate and show the result without writing.')
    .optional(),
  confirm: z
    .boolean()
    .describe('Required for irreversible actions.')
    .optional(),
  view: z
    .enum(['short', 'detail'])
    .describe('detail returns the full record of a one-item write.')
    .optional(),
})

export const WRITE_TOOL = {
  name: 'projects_write',
  title: 'Change records',
  description:
    'Create, update, link or delete 876 records. Send up to 25 items of one resource and action; each is checked and reported on its own. Get the input shape from projects_describe. Deletes and other irreversible actions need confirm: true.',
  annotations: {
    title: 'Change records',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: writeInputSchema,
} as const

export type WriteArgs = z.infer<typeof writeInputSchema>
type Item = WriteArgs['items'][number]
type Json = Record<string, unknown>

const VERBS: Record<string, 'created' | 'updated' | 'deleted' | 'linked'> = {
  create: 'created',
  update: 'updated',
  delete: 'deleted',
  link: 'linked',
}

/** The input a call to the operation gets for one item, or why it cannot. */
function inputFor(
  op: Operation,
  item: Item
): { input: Json } | { error: string } {
  const input: Json = { ...item.input }
  if (item.ref !== undefined && op.action !== 'create') {
    if (!op.refParam) return { error: REF_NOT_SUPPORTED }
    input[op.refParam] = item.ref
  }
  if (item.expectedRevision !== undefined) {
    if (!('expectedRevision' in op.inputSchema.shape))
      return { error: REVISION_NOT_SUPPORTED }
    input.expectedRevision = item.expectedRevision
  }
  return { input }
}

/** The native dry-run flag of an operation's input, when it has one. */
function nativeDryRun(op: Operation): string | undefined {
  return ['dryRun', 'preview'].find((key) => key in op.inputSchema.shape)
}

const textOf = (result: CallToolResult): string => {
  const first = (result.content ?? [])[0]
  return first && first.type === 'text' ? first.text : ''
}

function isRetryableError(result: CallToolResult): boolean {
  const error = (
    result.structuredContent as
      | { error?: { code?: unknown; retryable?: unknown } }
      | undefined
  )?.error
  if (!error) return false
  return (
    error.retryable === true ||
    (typeof error.code === 'string' && RETRYABLE_ERROR_CODES.has(error.code))
  )
}

/** The id of the record a write produced, when its result names one. */
function idOf(result: CallToolResult): string | undefined {
  const found = (value: unknown): string | undefined => {
    if (Array.isArray(value)) {
      for (const child of value) {
        const id = found(child)
        if (id) return id
      }
      return undefined
    }
    if (typeof value !== 'object' || value === null) return undefined
    const record = value as Json
    const head = record.identifier ?? record.id ?? record.key
    if (typeof head === 'string') return head
    for (const child of Object.values(record)) {
      const id = found(child)
      if (id) return id
    }
    return undefined
  }
  return found(result.structuredContent)
}

function stored(result: CallToolResult): CallToolResult {
  const [first, ...rest] = result.content ?? []
  const text = first && first.type === 'text' ? first.text : ''
  const [line, ...body] = text.split('\n')
  return {
    ...result,
    content: [
      {
        type: 'text',
        text: [line, DUPLICATE_IDEMPOTENCY_KEY, ...body].join('\n'),
      },
      ...rest,
    ],
  }
}

/**
 * Creates and updates answer with one line. A delete, link or archive already
 * answers with its small tombstone, and a handoff's answer is its prompt.
 */
const shortens = (op: Operation) =>
  (op.action === 'create' || op.action === 'update') &&
  op.resource !== 'work_handoff'

/** The record a write returned: the first object that carries an id. */
function recordOf(value: unknown): Json | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const record = value as Json
  if (typeof record.id === 'string') return record
  for (const child of Object.values(record)) {
    const found = recordOf(child)
    if (found) return found
  }
  return undefined
}

const shown = (value: unknown): string =>
  value === null || value === undefined
    ? 'none'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

/**
 * One write, answered like one item of several: the key, the title and what
 * changed, with the stored value of each field that was sent.
 */
function shortResult(
  result: CallToolResult,
  sent: Json,
  ref: string,
  first: string
): CallToolResult {
  const record = recordOf(result.structuredContent)
  if (!record) return withFirstLine(result, first)
  return withFirstLine(shortRecord(result, record, sent, ref), first)
}

function shortRecord(
  result: CallToolResult,
  record: Json,
  sent: Json,
  ref: string
): CallToolResult {
  const key =
    (typeof record.identifier === 'string' && record.identifier) ||
    (typeof record.key === 'string' && record.key) ||
    (record.id as string)
  const title =
    (typeof record.title === 'string' && record.title) ||
    (typeof record.name === 'string' && record.name) ||
    undefined
  const changed = Object.fromEntries(
    Object.keys(sent).map((field) => [
      field,
      field in record ? record[field] : sent[field],
    ])
  )
  const warnings = (result.structuredContent as { warnings?: unknown })
    ?.warnings
  const summary = Object.entries(changed)
    .map(([field, value]) => `${field} ${shown(value)}`)
    .join(', ')
  const text = `${key ?? ref}${title ? ` \u2014 ${title}` : ''}${summary ? `: ${summary}` : ''}`
  return {
    content: [{ type: 'text', text }, ...(result.content ?? []).slice(1)],
    structuredContent: {
      id: record.id,
      key,
      ...(typeof record.url === 'string' ? { url: record.url } : {}),
      changed,
      ...(Array.isArray(warnings) && warnings.length ? { warnings } : {}),
    },
  }
}

/** The `projects_write` handler. */
export async function handleWrite(
  deps: GatewayDeps,
  args: WriteArgs,
  extra: ServerContext,
  store: IdempotencyStore = processIdempotencyStore
): Promise<CallToolResult> {
  const { resource, action } = args
  const line = (detail: Parameters<typeof writeFirstLine>[2], dry = false) =>
    writeFirstLine(resource, action, detail, dry)
  const none = line({ ok: 0, total: args.items.length })
  const resolved = await resolveOperation(
    deps,
    'write',
    resource,
    action,
    extra
  )
  if ('result' in resolved) return withFirstLine(resolved.result, none)
  const { op } = resolved

  if (args.items.length > MAX_ITEMS)
    return withFirstLine(
      gatewayError('validation/batch-too-large', BATCH_TOO_LARGE),
      none
    )
  if (CONFIRM_ACTIONS.has(op.action) && args.confirm !== true)
    return withFirstLine(
      gatewayError(
        'validation/confirm-required',
        confirmRequired(resource, action)
      ),
      none
    )

  const dryRun = args.dryRun === true
  const key =
    args.idempotencyKey && !dryRun
      ? store.keyFor(args.idempotencyKey, resource, action, args.items)
      : undefined
  const earlier = key ? store.get(key) : undefined
  if (earlier) return stored(earlier)

  const native = dryRun ? nativeDryRun(op) : undefined
  // A corrected call is offered for one item: a batch is answered line by line.
  const corrected = (result: CallToolResult) =>
    args.items.length === 1
      ? withCorrectedCall(result, 'projects_write', args)
      : result
  const outcomes: {
    index: number
    ref?: string
    ok: boolean
    id?: string
    error?: string
    result: CallToolResult
    normalized?: unknown
  }[] = []

  // If the limit cuts the batch short, say which items finished.
  let current = 0
  setCallProgress(() =>
    [
      ...outcomes.map((o) =>
        mixedBatchLine(
          o.index,
          o.ref,
          o.ok ? { ok: true, id: o.id } : { ok: false, message: o.error ?? '' }
        )
      ),
      `${current} ${args.items[current]?.ref ?? 'new'}: may have been saved`,
      ...(args.items.length === current + 2
        ? [`Item ${current + 1} was not started.`]
        : args.items.length > current + 2
          ? [`Items ${current + 1} to ${args.items.length - 1} were not started.`]
          : []),
    ].join('\n')
  )
  for (const [index, item] of args.items.entries()) {
    current = index
    const prepared = inputFor(op, item)
    if ('error' in prepared) {
      outcomes.push({
        index,
        ref: item.ref,
        ok: false,
        error: prepared.error,
        result: gatewayError('validation/item', prepared.error),
      })
      continue
    }
    const input = native
      ? { ...prepared.input, [native]: true }
      : prepared.input
    if (dryRun && !native) {
      const checked = await deps.registry.validate(op.id, input)
      const refused = checked.ok ? undefined : await corrected(checked.result)
      outcomes.push(
        checked.ok
          ? {
              index,
              ref: item.ref,
              ok: true,
              normalized: checked.value,
              result: { content: [] },
            }
          : {
              index,
              ref: item.ref,
              ok: false,
              error: errorMessage(refused!),
              result: refused!,
            }
      )
      continue
    }
    const raw = await deps.registry.dispatch(op.id, input, extra)
    const result = withNotAuthorizedText(
      await corrected(raw),
      action,
      resource,
      item.ref
    )
    outcomes.push({
      index,
      ref: item.ref,
      ok: !result.isError,
      ...(result.isError
        ? {
            error: isUnauthorized(result)
              ? textOf(result)
              : errorMessage(result),
          }
        : { id: idOf(result) }),
      result,
    })
  }

  const ok = outcomes.filter((o) => o.ok).length
  const total = outcomes.length
  const retryableFailures = outcomes.filter(
    (outcome) => !outcome.ok && isRetryableError(outcome.result)
  ).length

  let output: CallToolResult
  if (dryRun && total === 1 && ok === 0) {
    // One refused item: the refusal is the answer, with its corrected call.
    output = withFirstLine(outcomes[0]!.result, line({ ok, total }, true))
  } else if (dryRun) {
    const lines = outcomes.map((o) =>
      o.ok
        ? mixedBatchLine(o.index, o.ref, { ok: true }) +
          ` ${JSON.stringify(o.normalized ?? textOf(o.result))}`
        : mixedBatchLine(o.index, o.ref, { ok: false, message: o.error ?? '' })
    )
    output = withFirstLine(
      {
        ...(ok === 0 ? { isError: true } : {}),
        content: [
          { type: 'text', text: [DRY_RUN_HEADER, ...lines].join('\n') },
        ],
        structuredContent: {
          dryRun: true,
          results: outcomes.map((o) => ({
            index: o.index,
            ref: o.ref,
            ok: o.ok,
            ...(o.ok ? { input: o.normalized } : { error: o.error }),
          })),
        },
      },
      line({ ok, total }, true)
    )
  } else if (outcomes.length === 1) {
    const only = outcomes[0]!
    const id = only.ref ?? only.id ?? 'new'
    const first = only.ok
      ? line({ ref: only.id ?? id, verb: VERBS[op.action] ?? 'done' })
      : none
    output =
      only.ok && args.view !== 'detail' && shortens(op)
        ? shortResult(only.result, args.items[0]!.input, only.id ?? id, first)
        : withFirstLine(only.result, first)
  } else {
    const appended = outcomes.flatMap((o) =>
      o.ok ? (o.result.content ?? []).slice(1) : []
    )
    output = withFirstLine(
      {
        ...(ok === 0 ? { isError: true } : {}),
        content: [
          {
            type: 'text',
            text: [
              mixedBatchHeader(ok, total),
              ...outcomes.map((o) =>
                mixedBatchLine(
                  o.index,
                  o.ref,
                  o.ok
                    ? { ok: true, ...(o.id ? { id: o.id } : {}) }
                    : { ok: false, message: o.error ?? '' }
                )
              ),
            ].join('\n'),
          },
          ...appended,
        ],
        structuredContent: {
          results: outcomes.map((o) => ({
            index: o.index,
            ref: o.ref,
            ok: o.ok,
            ...(o.id ? { id: o.id } : {}),
            ...(o.error ? { error: o.error } : {}),
          })),
        },
      },
      line({ ok, total })
    )
  }
  if (key && retryableFailures === 0) store.set(key, output)
  if (key && retryableFailures > 0 && ok > 0) {
    const text = textOf(output)
    output = {
      ...output,
      content: [
        {
          ...output.content![0],
          type: 'text',
          text: `${text}\nRetrying with the same idempotencyKey re-sends the whole batch; retry only the failed items.`,
        },
        ...(output.content ?? []).slice(1),
      ],
    }
  }
  return output
}

export function registerWriteTool(
  server: McpServer,
  deps: GatewayDeps,
  store: IdempotencyStore = processIdempotencyStore
) {
  return registerGatewayTool(server, WRITE_TOOL, (args, extra) =>
    handleWrite(deps, args, extra, store)
  )
}
