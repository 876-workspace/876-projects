import type { StatusFilterOption } from '@876/ui/status-filter-heading'

/** Lifecycle values a member row carries and the filter can narrow to. */
const MEMBER_STATUSES = new Set(['active', 'suspended'])

export const USER_STATUS_OPTIONS: StatusFilterOption[] = [
  { value: 'all', label: 'All Users' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
]

/**
 * Resolves the raw `?status` value for the Users list. Absent means Active —
 * the list's default; `all` means no filter; an unknown value falls back to
 * Active so a stale or hand-edited link never lands on an empty roster.
 */
export function resolveUserStatus(raw: string | null | undefined): string {
  if (raw === 'all') return 'all'
  return raw && MEMBER_STATUSES.has(raw) ? raw : 'active'
}
