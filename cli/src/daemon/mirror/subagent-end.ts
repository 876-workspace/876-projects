/**
 * How a sub-agent of Claude Code ends, as the transcript of its parent says it:
 * the result of the `Agent` call, or the notice of one that ran in the
 * background.
 */
import { statSync } from 'node:fs'
import { open } from 'node:fs/promises'

import type { HookEndInput } from '../../integration/hook-client.js'
import { handBackEnd } from '../../integration/hook-run.js'

/** The tail read first, and the most read in one pass after that. */
const SCAN_BYTES = 256 * 1024

/** A sub-agent's answer counts as its end once its file rested this long. */
const ANSWER_RESTS_MS = 5_000

export type Waiting = { agentId: string; toolUseId?: string }

export type EndScan = {
  /** Where the next scan starts. */
  offset: number
  ends: Map<string, HookEndInput>
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const NOTICE_STATUS: Record<string, string> = {
  completed: 'completed',
  failed: 'failed',
  killed: 'canceled',
  stopped: 'canceled',
}

/** The text of a notice line the tool wrote itself; never of an answer. */
function noticeText(entry: Record<string, unknown>): string {
  const text =
    entry.type === 'queue-operation'
      ? entry.content
      : entry.type === 'attachment'
        ? record(entry.attachment).prompt
        : entry.type === 'user'
          ? record(entry.message).content
          : null
  return typeof text === 'string' &&
    text.trimStart().startsWith('<task-notification>')
    ? text
    : ''
}

function endOf(
  entry: Record<string, unknown>,
  waiting: Waiting
): HookEndInput | null {
  const notice = noticeText(entry)
  if (notice) {
    if (!notice.includes(`<task-id>${waiting.agentId}</task-id>`)) return null
    const status = /<status>(\w+)<\/status>/.exec(notice)?.[1]
    return handBackEnd({ status: NOTICE_STATUS[status ?? ''] })
  }
  if (entry.type !== 'user') return null

  const result = record(entry.toolUseResult)
  // An asynchronous launch has a status of its own, which ends nothing.
  if (result.agentId === waiting.agentId) return handBackEnd(result)

  const content = record(entry.message).content
  const failed =
    waiting.toolUseId !== undefined && Array.isArray(content)
      ? content
          .map(record)
          .find(
            (block) =>
              block.tool_use_id === waiting.toolUseId && block.is_error === true
          )
      : undefined
  if (!failed) return null
  // The reason stays on the machine: it can hold what the sub-agent wrote.
  return handBackEnd({
    status: /interrupted|rejected/i.test(JSON.stringify(failed))
      ? 'interrupted'
      : 'failed',
  })
}

/** Looks for the ends of `waiting` in what was added since `offset`. */
export async function scanForEnds(
  file: string,
  offset: number | null,
  waiting: readonly Waiting[]
): Promise<EndScan> {
  const ends = new Map<string, HookEndInput>()
  const handle = await open(file, 'r').catch(() => null)
  if (!handle) return { offset: offset ?? 0, ends }
  try {
    const { size } = await handle.stat()
    // A shorter file is another file.
    const from =
      offset === null || offset > size ? Math.max(0, size - SCAN_BYTES) : offset
    const buffer = Buffer.alloc(Math.min(SCAN_BYTES, size - from))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, from)
    const data = buffer.subarray(0, bytesRead)
    const newline = data.lastIndexOf(10)
    // A line longer than a whole step is passed over, or the scan would stand.
    const next =
      newline >= 0
        ? from + newline + 1
        : bytesRead === SCAN_BYTES
          ? from + bytesRead
          : from

    for (const line of data
      .subarray(0, newline + 1)
      .toString()
      .split('\n')) {
      const named = waiting.filter(
        (item) =>
          !ends.has(item.agentId) &&
          (line.includes(item.agentId) ||
            (item.toolUseId !== undefined && line.includes(item.toolUseId)))
      )
      if (!named.length) continue
      let entry: Record<string, unknown>
      try {
        entry = record(JSON.parse(line))
      } catch {
        continue
      }
      for (const item of named) {
        const end = endOf(entry, item)
        if (end) ends.set(item.agentId, end)
      }
    }
    return { offset: next, ends }
  } finally {
    await handle.close()
  }
}

/** A sub-agent that runs in the background ends with its own answer. */
export function answeredAndRested(
  transcriptFile: string,
  activityKind: string | undefined,
  now: number
): boolean {
  if (activityKind !== 'waiting') return false
  try {
    return now - statSync(transcriptFile).mtimeMs >= ANSWER_RESTS_MS
  } catch {
    return false
  }
}
