import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocsPageDetail } from '@876/projects/contracts'
import { docsPublicationLabel } from '@876/projects/docs-publication'

import { docsPageHref } from '../docs-tree.js'
import { docsDateInWords, docsVerifiedAt } from '../docs-trust-text.js'

/** Each source once, as "path · symbol", in the order the sections cite them. */
function pageSources(detail: DocsPageDetail): string[] {
  const seen = new Set<string>()
  for (const section of detail.sections)
    for (const source of section.provenance?.sources ?? []) {
      if (!source.path) continue
      seen.add(
        source.symbol ? `${source.path} · ${source.symbol}` : source.path
      )
    }
  return [...seen]
}

/**
 * One collapsed block after the article, for everyone (D04): when the page was
 * last checked against the code, in words; where it came from; its revisions.
 * Publication and review state arrive only in a maintainer's read, so readers
 * never see them. The panels in `children` (sources, the Why panel, traces)
 * render only here, never in the reading flow.
 */
export function DocsAboutPage({
  detail,
  base,
  label = 'About this page',
  children,
}: {
  detail: DocsPageDetail
  base: string
  label?: string
  children?: ReactNode
}) {
  const inferred = detail.sections.some(
    (section) => section.provenance?.origin === 'agent-inferred'
  )
  const unreviewed = detail.sections.some(
    (section) =>
      section.provenance?.scope === 'orientation' &&
      section.provenance.reviewState === 'unreviewed'
  )
  const verifiedAt = docsVerifiedAt(detail)
  const sources = pageSources(detail)
  const status = [
    detail.sections.length && detail.publication?.boundary
      ? docsPublicationLabel(detail.publication)
      : null,
    inferred ? 'Inferred' : null,
    unreviewed ? 'Orientation — unreviewed' : null,
  ].filter(Boolean)
  return (
    <details className="group border-line mt-8 border-t pt-4">
      <summary className="text-fg-muted text-small cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="mr-1 inline-block transition-transform group-open:rotate-90"
        >
          ▸
        </span>
        {label}
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        {verifiedAt !== null ? (
          <p className="text-small">
            Checked against the code on {docsDateInWords(verifiedAt)}
          </p>
        ) : null}
        {sources.length > 0 ? (
          <div className="text-small">
            <p className="font-medium">Sources</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {sources.map((source) => (
                <li key={source} className="break-words">
                  {source}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {status.length > 0 ? (
          <p className="text-fg-muted text-small">{status.join(' · ')}</p>
        ) : null}
        {children}
        <p className="text-small">
          <Link
            href={docsPageHref(`${base}/revisions`, detail.page.key)}
            className="focus-visible:outline-info text-fg-muted hover:text-fg rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Revision history
          </Link>
        </p>
      </div>
    </details>
  )
}
