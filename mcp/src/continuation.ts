import type {
  ClientError,
  RecordAttachmentListEnvelope,
  RecordAttachmentTruncationReason,
} from '@876/projects/contracts'

import {
  PAGINATION_STALLED_CODE,
  type CollectStop,
  type Continuation,
} from './cursor-pages.js'

export type ContinuationCallArg = {
  name: string
  value: string | number | boolean
}

/**
 * Stop reasons the formatter can explain. Cursor collectors report
 * `CollectStop`; attachment scans add request-budget and deadline
 * stops, which map here so every continuation names its own cause.
 */
export type FormatStopReason = CollectStop | 'scan-budget' | 'deadline'

export type FormatContinuationInput = {
  noun: string
  nounSingular?: string
  /** Items carried by this response (the current window, not the total). */
  shown: number
  startedAfter: string | null
  totalCount: number | null
  /** Why a capped walk stopped; omitted for single-page tools. */
  stoppedBy?: FormatStopReason
  continuation: Continuation
  tool: string
  args?: ContinuationCallArg[]
  cursorParam: string
}

/**
 * The one shared continuation message for paged MCP evidence. It names
 * the exact tool call and cursor so the agent never has to infer how to
 * continue, and it never presents a resumed window as "N of total".
 * Returns null when nothing remains so callers show no instruction.
 */
export function formatContinuation(
  input: FormatContinuationInput
): string | null {
  if (!input.continuation.hasMore) return null
  const next = input.continuation.next
  const unit =
    input.shown === 1 ? (input.nounSingular ?? input.noun) : input.noun
  const totalUnit =
    input.totalCount === 1 ? (input.nounSingular ?? input.noun) : input.noun
  const first =
    input.startedAfter === null
      ? input.totalCount === null
        ? `Showing ${input.shown} ${unit}.`
        : `Showing ${input.shown} of ${input.totalCount} ${totalUnit}.`
      : input.totalCount === null
        ? `Showing ${input.shown} ${unit} after ${input.startedAfter}.`
        : `Showing ${input.shown} ${unit} after ${input.startedAfter}. Collection total: ${input.totalCount}.`
  const stopped =
    input.stoppedBy === 'size-budget'
      ? ' Intake stopped at the context-size budget.'
      : input.stoppedBy === 'item-cap'
        ? ' Intake stopped at the item limit.'
        : input.stoppedBy === 'scan-budget'
          ? ' The scan reached its request budget.'
          : input.stoppedBy === 'deadline'
            ? ' The scan reached its deadline.'
            : ''
  const callLines = [
    ...(input.args ?? []).map(
      (arg) => `  ${arg.name}: ${JSON.stringify(arg.value)},`
    ),
    `  ${input.cursorParam}: ${JSON.stringify(next)}`,
  ]
  return (
    `${first}${stopped} More ${input.noun} remain.\n\n` +
    `Continue:\n${input.tool} {\n${callLines.join('\n')}\n}`
  )
}

/**
 * Continuation text for one attachment page. Attachment scans report
 * no global total, and echoing the opaque cursor in prose would bloat
 * context, so the window is stated plainly and the Continue block
 * below carries the exact resume call. Callers must repeat the
 * resource binding (resourceType, resourceId, includeComments) in
 * `args`: the cursor is rejected for any other request.
 */
export function formatAttachmentContinuation(
  envelope: RecordAttachmentListEnvelope,
  args: ContinuationCallArg[]
): string | null {
  if (!envelope.truncated) return null
  if (envelope.nextCursor === null || envelope.truncationReason === null)
    throw new Error(
      'Attachment pagination violated its contract: truncated without nextCursor.'
    )
  const shown =
    envelope.attachments.length +
    envelope.commentAttachments.reduce(
      (total, group) => total + group.attachments.length,
      0
    )
  const stoppedBy: FormatStopReason =
    envelope.truncationReason === 'entry-limit'
      ? 'item-cap'
      : envelope.truncationReason
  return formatContinuation({
    noun: 'attachments',
    nounSingular: 'attachment',
    shown,
    startedAfter: null,
    totalCount: null,
    stoppedBy,
    continuation: { hasMore: true, next: envelope.nextCursor },
    tool: 'record_attachments_list',
    args,
    cursorParam: 'cursor',
  })
}

export function truncationReasonLabel(
  reason: RecordAttachmentTruncationReason
): string {
  if (reason === 'entry-limit') return 'entry limit'
  if (reason === 'scan-budget') return 'scan request budget'
  return 'scan deadline'
}

export type PageContinuation = {
  startedAfter: string | null
  totalCount: number | null
} & Continuation

export type PageContinuationResult =
  { data: PageContinuation; error: null } | { data: null; error: ClientError }

/**
 * Builds continuation state for single-page tools from one API page. A
 * page that claims more results without a usable cursor (empty, missing
 * identity, or echoing the supplied cursor) is a pagination stall, not
 * a continuable result, so it fails explicitly instead of stranding the
 * agent without a next action.
 */
export function pageContinuation<T extends { id: string }>(input: {
  items: readonly T[]
  hasMore: boolean
  startingAfter?: string
  totalCount: number | null
}): PageContinuationResult {
  const startedAfter = input.startingAfter ?? null
  if (!input.hasMore)
    return {
      data: {
        startedAfter,
        totalCount: input.totalCount,
        hasMore: false,
        next: null,
      },
      error: null,
    }
  const next = input.items[input.items.length - 1]?.id
  if (next === undefined || next === startedAfter)
    return {
      data: null,
      error: {
        code: PAGINATION_STALLED_CODE,
        message:
          startedAfter === null
            ? 'Pagination stalled: the API reported more results but the page cannot advance the cursor.'
            : `Pagination stalled: the API reported more results after ${startedAfter} but the page cannot advance the cursor.`,
      },
    }
  return {
    data: { startedAfter, totalCount: input.totalCount, hasMore: true, next },
    error: null,
  }
}
