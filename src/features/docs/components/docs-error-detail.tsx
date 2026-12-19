import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocsErrorReferenceEntry } from '@876/projects/contracts'

import { docsKeyHref } from '../docs-sdk-reference.js'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-fg text-body font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Gap() {
  return (
    <p className="text-fg-muted text-small mt-2 italic">Not documented yet</p>
  )
}

/**
 * One error code's page (D05): what it means, what triggers it, how to
 * recover, the endpoints and SDK methods that raise it, and how the SDK
 * represents it.
 */
export function DocsErrorDetail({
  entry,
  base,
}: {
  entry: DocsErrorReferenceEntry
  base: string
}) {
  return (
    <article data-testid="docs-error-detail">
      <h1 className="text-fg font-mono text-[22px] font-semibold break-all">
        {entry.code}
      </h1>
      <p className="text-fg-muted text-small mt-1">
        {[
          entry.status ? `HTTP ${entry.status}` : 'No HTTP status',
          entry.category,
          entry.retryable === null
            ? null
            : entry.retryable
              ? 'Retryable'
              : 'Not retryable',
          entry.service,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {entry.message ? (
        <p className="text-body mt-3 leading-relaxed">{entry.message}</p>
      ) : null}
      <Part title="Description">
        {entry.annotation?.meaning ? (
          <p className="text-body mt-2">{entry.annotation.meaning}</p>
        ) : (
          <Gap />
        )}
      </Part>
      <Part title="When it happens">
        {entry.annotation?.trigger ? (
          <p className="text-body mt-2">{entry.annotation.trigger}</p>
        ) : (
          <Gap />
        )}
      </Part>
      <Part title="How to recover">
        {entry.annotation?.recovery ? (
          <p className="text-body mt-2">{entry.annotation.recovery}</p>
        ) : (
          <Gap />
        )}
      </Part>
      <Part title="Raised by">
        {entry.endpoints.length || entry.sdkMethods.length ? (
          <ul className="text-small mt-2 flex flex-col gap-1 font-mono">
            {entry.endpoints.map((endpoint) => {
              const label =
                `${endpoint.method ?? ''} ${endpoint.path ?? endpoint.entityKey}`.trim()
              return (
                <li key={endpoint.entityKey}>
                  {endpoint.pageKey ? (
                    <Link
                      href={docsKeyHref(base, endpoint.pageKey)}
                      className="hover:underline"
                    >
                      {label}
                    </Link>
                  ) : (
                    label
                  )}
                </li>
              )
            })}
            {entry.sdkMethods.map((method) => (
              <li key={method.entityKey}>
                {method.pageKey ? (
                  <Link
                    href={docsKeyHref(base, method.pageKey)}
                    className="hover:underline"
                  >
                    {method.name}
                  </Link>
                ) : (
                  method.name
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-small mt-2">
            Discovery found no operation that raises this code.
          </p>
        )}
      </Part>
      <Part title="In the SDK">
        <p className="text-small mt-2">
          {entry.sdkName ? (
            <>
              Thrown as <code className="font-mono">{entry.sdkName}</code> with{' '}
              <code className="font-mono">code</code> set to{' '}
              <code className="font-mono">{entry.code}</code>.
            </>
          ) : (
            <>
              The error&apos;s <code className="font-mono">code</code> field is{' '}
              <code className="font-mono">{entry.code}</code>.
            </>
          )}
        </p>
      </Part>
    </article>
  )
}
