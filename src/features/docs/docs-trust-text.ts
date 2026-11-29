import type { DocsUnitKind } from '@876/projects/contracts'

import type { DocsUnitStatus } from './docs-units.js'

// The trust line, in words. Maintainers read it in the status dot's tooltip
// (D04); the About block reads the date. It lives apart from `docs-units.ts`
// so the client trust line does not pull the templates into the browser.

/** The one reading of a page's stored status; "verified" ends before its date. */
export const DOCS_STATUS_PHRASES = {
  stale: 'The code changed after this page was checked',
  verified: 'Checked against the code on',
  draft: 'Not yet checked against the code',
  stub: 'Not documented yet',
} as const satisfies Record<DocsUnitStatus, string>

export const DOCS_INFERRED_PHRASE = 'Written from indirect evidence'
export const DOCS_UNDECIDED_PHRASE = 'Nobody decided this'

/** A date in words: "3 November 2026". UTC, so server and browser agree. */
export function docsDateInWords(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/** The trust line as one string, for a tooltip. */
export function docsTrustLineText({
  status,
  confidence,
  verifiedAt,
  kind,
  ruleStatus,
}: {
  status: DocsUnitStatus
  confidence: 'observed' | 'inferred'
  verifiedAt: number | null
  kind: DocsUnitKind | null
  ruleStatus?: unknown
}): string {
  return [
    status === 'verified'
      ? `${DOCS_STATUS_PHRASES.verified} ${verifiedAt === null ? '—' : docsDateInWords(verifiedAt)}`
      : DOCS_STATUS_PHRASES[status],
    confidence === 'inferred' ? DOCS_INFERRED_PHRASE : null,
    kind === 'business-rule' && ruleStatus === 'undefined'
      ? DOCS_UNDECIDED_PHRASE
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** When a page was last checked against the code, or null if it never was. */
export function docsVerifiedAt(detail: {
  publication?: { evidence?: { observedAt?: number | null } | null }
  sections: readonly { verifiedAt: number | null }[]
}): number | null {
  const dates = [
    detail.publication?.evidence?.observedAt,
    ...detail.sections.map((section) => section.verifiedAt),
  ].filter((date): date is number => date !== null && date !== undefined)
  return dates.length ? Math.max(...dates) : null
}
