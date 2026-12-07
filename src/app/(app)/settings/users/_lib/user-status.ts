export type UserStatusOption = {
  value: string
  label: string
}

/** Lifecycle values a member row carries and the filter can narrow to. */
const MEMBER_STATUSES = new Set(['active', 'suspended'])

export const USER_STATUS_OPTIONS: UserStatusOption[] = [
  { value: 'active', label: 'Active users' },
  { value: 'suspended', label: 'Suspended users' },
  { value: 'all', label: 'All users' },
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
