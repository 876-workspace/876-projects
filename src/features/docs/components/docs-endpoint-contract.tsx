import Link from 'next/link'
import type { DocsEndpointContract } from '@876/projects/contracts'

import { errorReferenceHref } from '../docs-endpoint-contract.js'

/**
 * The error codes an endpoint raises, from discovery (D04), each linking to
 * its entry in the error reference.
 */
export function DocsEndpointErrors({
  raises,
  base,
}: {
  raises: DocsEndpointContract['raises']
  base: string
}) {
  return (
    <ul
      className="divide-line border-line mt-3 divide-y rounded-md border"
      data-testid="docs-endpoint-errors"
    >
      {raises.map((error) => (
        <li
          key={error.code}
          className="flex min-w-0 flex-col gap-0.5 px-3 py-2 sm:flex-row sm:gap-3"
        >
          <span className="text-fg-muted text-small w-12 shrink-0 font-mono">
            {error.status ?? '—'}
          </span>
          <span className="min-w-0">
            <Link
              href={errorReferenceHref(base, error.code)}
              className="text-fg text-small font-mono break-all hover:underline"
            >
              {error.code}
            </Link>
            {error.message ? (
              <span className="text-fg-muted text-small block">
                {error.message}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** A core endpoint section with nothing stored: a visible gap, not filler. */
export function DocsEndpointGap() {
  return (
    <p
      className="text-fg-muted text-small mt-3 italic"
      data-testid="docs-endpoint-gap"
    >
      Not documented yet
    </p>
  )
}
