'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import type { DocsUnitKind } from '@876/projects/contracts'
import {
  docsConfidenceVocabulary,
  docsRuleStatusVocabulary,
  docsUnitStatusVocabulary,
  type DocsUnitStatus,
} from '@876/projects/docs-vocabulary'

import type { StatusTone } from '@/features/projects/status-tones'
import { formatDate } from '@/features/projects/format-date'
import {
  DOCS_INFERRED_PHRASE,
  DOCS_STATUS_PHRASES,
  DOCS_UNDECIDED_PHRASE,
} from '../docs-trust-text.js'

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
      {DOCS_INFERRED_PHRASE}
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
        {status === 'verified' ? (
          <>
            {DOCS_STATUS_PHRASES.verified}{' '}
            <DocsVerificationDate verifiedAt={verifiedAt} />
          </>
        ) : (
          DOCS_STATUS_PHRASES[status]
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
            {DOCS_UNDECIDED_PHRASE}
          </span>
        </>
      ) : null}
    </p>
  )
}

/**
 * The maintainer's status dot beside the page title (D04): green when the page
 * is current, amber when it is out of date, not yet checked or incomplete, grey
 * while it awaits approval. The tooltip is the trust-line text; the dot links
 * to the page in Maintain. Readers never receive it.
 */
export function DocsStatusDot({
  tone,
  text,
  href,
}: {
  tone: Extract<StatusTone, 'positive' | 'warning' | 'neutral'>
  text: string
  href: string
}) {
  return (
    <Link
      href={href}
      title={text}
      aria-label={`${text}. Open this page in Maintain`}
      data-testid="docs-status-dot"
      data-tone={tone}
      className="focus-visible:outline-info inline-flex items-center rounded-full p-1 align-middle focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <span
        data-tone={tone}
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-full bg-(--tone)"
      />
    </Link>
  )
}
