import {
  MAX_DISPLAYED_NOTICES,
  formatNoticeBlock,
  type ExecutionNotice,
} from '@876/projects/notices'
import type { SessionState } from '@876/projects/agent-session-state'
import { daemonMarkNoticesSeen, daemonUnseenNotices } from '../daemon/hook.js'
import type { HookSessionApi } from './hook-client.js'

/** A session counts as delegating for this long after its last delegation signal. */
export const DELEGATING_WINDOW_MS = 24 * 60 * 60_000
/** Fetching and marking notices share this budget inside a hook. */
export const HOOK_NOTICE_BUDGET_MS = 1500
/** The daemon answers from its cache; it gets less than the whole budget so the API can still be asked. */
const DAEMON_NOTICE_WAIT_MS = 800

/** Notices that end or suspend delegated work; only these re-open a finished turn. */
export const TERMINAL_NOTICE_KINDS: ReadonlySet<string> = new Set([
  'child.exited',
  'child.lost',
  'route.suspended',
])

/** runtime-text §5: lead line before the block at Stop. */
export const STOP_NOTICE_LEAD =
  '876: your delegated work changed while you were working. Act on these notices before you finish, and do not describe a worker as running unless projects_read resource delegation says so.'

export const delegatingUntil = (now = Date.now()) => ({
  until: now + DELEGATING_WINDOW_MS,
})

/** True with open harness sub-agents or a delegation signal in the last 24 h. */
export function isDelegating(state: SessionState, now = Date.now()): boolean {
  return (
    (state.delegating?.until ?? 0) > now ||
    Object.keys(state.children ?? {}).length > 0
  )
}

export interface NoticeFetch {
  homeDir: string
  env: Record<string, string | undefined>
  executionId: string
  /** Resolved only when the daemon cannot answer. */
  api: () => Promise<HookSessionApi | null>
  /** Only these kinds are delivered; the others stay unseen. */
  kinds?: ReadonlySet<string>
}

/**
 * The notice block for one execution, or '' when there is nothing to say.
 * Daemon first, API second, one shared budget. Fails open. A notice is
 * delivered only after this call claimed it (the server lists newly marked ids),
 * so no output repeats a notice another one delivered.
 */
export async function noticeBlock(input: NoticeFetch): Promise<string> {
  const deadline = Date.now() + HOOK_NOTICE_BUDGET_MS
  const left = () => Math.max(deadline - Date.now(), 0)
  try {
    const fetched =
      (await daemonUnseenNotices(
        input,
        input.executionId,
        Math.min(DAEMON_NOTICE_WAIT_MS, left())
      )) ?? (await fromApi(input, left))
    const wanted = input.kinds
      ? fetched.filter((notice) => input.kinds!.has(notice.kind))
      : fetched
    const shown = wanted.slice(0, MAX_DISPLAYED_NOTICES)
    if (shown.length === 0 || left() === 0) return ''
    const ids = shown.map((notice) => notice.id)
    const confirmed = new Set(
      (await daemonMarkNoticesSeen(
        input,
        input.executionId,
        ids,
        Math.min(DAEMON_NOTICE_WAIT_MS, left())
      )) ?? (await markViaApi(input, ids, left))
    )
    // `seen` lists only the notices this call claimed; one already marked by
    // the MCP appender or another hook is not shown again.
    const delivered = shown.filter((notice) => confirmed.has(notice.id))
    return formatNoticeBlock(
      delivered,
      Date.now(),
      wanted.length - shown.length
    )
  } catch {
    return ''
  }
}

async function fromApi(
  input: NoticeFetch,
  left: () => number
): Promise<ExecutionNotice[]> {
  const api = await input.api()
  return api && left() > 0 ? api.unseenNotices(input.executionId, left()) : []
}

async function markViaApi(
  input: NoticeFetch,
  ids: string[],
  left: () => number
): Promise<string[]> {
  const api = await input.api()
  return api && left() > 0
    ? api.markNoticesSeen(input.executionId, ids, left())
    : []
}
