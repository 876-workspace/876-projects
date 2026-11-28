import type { RowStatus } from '@/features/agents/presence/row-status'

type Session = { status: string; live: boolean }

const base = {
  face: null,
  reason: null,
  hint: null,
  stale: false,
  launchFailed: false,
  untitled: false,
} as const

/**
 * Work-context sessions carry only a status string, so the full presence
 * `rowStatus` (which needs reports and activity) does not apply. This maps to
 * the same five face statuses.
 */
export function sessionBadge(session: Session): RowStatus {
  const status = session.status.toLowerCase()
  if (session.live)
    return { ...base, kind: 'working', label: 'Working', tone: 'live' }
  if (/handed|taken|supersed/.test(status))
    return { ...base, kind: 'superseded', label: 'Stopped', face: 'taken over', tone: 'muted' }
  if (/complet|done|success/.test(status))
    return { ...base, kind: 'done', label: 'Done', tone: 'good' }
  return {
    ...base,
    kind: 'quiet',
    label: 'Stopped',
    tone: /fail|error|crash/.test(status) ? 'bad' : 'muted',
  }
}
