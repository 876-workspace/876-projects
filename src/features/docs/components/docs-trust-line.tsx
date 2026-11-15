'use client'

import { useSyncExternalStore } from 'react'
import type { DocsUnitKind } from '@876/projects/contracts'
import {
  docsConfidenceVocabulary,
  docsRuleStatusVocabulary,
  docsUnitStatusVocabulary,
  type DocsUnitStatus,
} from '@876/projects/docs-vocabulary'

import { formatDate } from '@/features/projects/format-date'

const subscribe = () => () => {}

function DocsVerificationDate({ verifiedAt }: { verifiedAt: number | null }) {
  // Keep hydration consistent, then use the reader's locale and time zone.
  const date = useSyncExternalStore(
    subscribe,
    () =>
      verifiedAt === null
        ? formatDate(null)
        : new Date(verifiedAt * 1000).toLocaleDateString(navigator.language, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }),
    () => formatDate(verifiedAt)
  )
  if (verifiedAt === null) return date
  return (
    <time dateTime={new Date(verifiedAt * 1000).toISOString()}>{date}</time>
  )
}

/** Used both in the page's trust line and beside unconfirmed content. */
export function DocsInferredLabel() {
  return (
    <span
      title={docsConfidenceVocabulary.inferred.definition}
      className="text-fg-muted text-small font-normal"
    >
      Written from indirect evidence
    </span>
  )
}

/** One reading of stored page status, confidence and business-rule status. */
export function DocsTrustLine({
  status,
  confidence,
  verifiedAt,
  kind,
  ruleStatus,
}: {
  status: DocsUnitStatus
  confidence: 'observed' | 'inferred'
  /** Unix seconds from verification evidence, never the page's update time. */
  verifiedAt: number | null
  kind: DocsUnitKind | null
  ruleStatus?: unknown
}) {
  return (
    <p className="text-fg-muted text-small mt-2" data-testid="docs-trust-line">
      <span title={docsUnitStatusVocabulary[status].definition}>
        {status === 'stale' ? (
          'The code changed after this page was checked'
        ) : status === 'verified' ? (
          <>
            Checked against the code on{' '}
            <DocsVerificationDate verifiedAt={verifiedAt} />
          </>
        ) : status === 'draft' ? (
          'Not yet checked against the code'
        ) : (
          'Not documented yet'
        )}
      </span>
      {confidence === 'inferred' ? (
        <>
          {' · '}
          <DocsInferredLabel />
        </>
      ) : null}
      {kind === 'business-rule' && ruleStatus === 'undefined' ? (
        <>
          {' · '}
          <span title={docsRuleStatusVocabulary.undefined.definition}>
            Nobody decided this
          </span>
        </>
      ) : null}
    </p>
  )
}
