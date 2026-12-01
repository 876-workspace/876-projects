import type { IssueClaim } from '@876/projects/contracts'
import { formatAge } from './fleet-view-model'

/** `claude (account-2) · 14m`: who holds an Issue and for how long. Never the machine's private details. */
export function claimLabel(
  claim: Pick<IssueClaim, 'harness' | 'accountLabel' | 'startedAt' | 'joined'>,
  now: number
): string {
  const who = [claim.harness ?? 'Agent', claim.accountLabel ? `(${claim.accountLabel})` : null]
    .filter(Boolean)
    .join(' ')
  return `${who} · ${formatAge(now - claim.startedAt)}${claim.joined ? ' · joined' : ''}`
}

/** One summary for several claims: the first, plus how many more. */
export function claimsSummary(
  claims: readonly IssueClaim[] | undefined,
  now: number
): string | null {
  if (!claims?.length) return null
  const first = claimLabel(claims[0]!, now)
  return claims.length > 1 ? `${first} +${claims.length - 1}` : first
}
