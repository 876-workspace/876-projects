import Link from 'next/link'
import type { DocsApiIntroductionSection } from '@876/projects/contracts'

const STATUS_TEXT = {
  'not-documented': 'Not documented yet',
  'not-supported': 'Not supported',
} as const

/**
 * The introduction of an API reference publication (D04): Introduction, Base
 * URL, Authentication and the other sections, each filled from policy and
 * discovery. A section with no evidence says so; nothing is invented.
 */
export function DocsApiIntroduction({
  sections,
  pagesBase,
}: {
  sections: readonly DocsApiIntroductionSection[]
  pagesBase: string
}) {
  return (
    <section
      aria-labelledby="api-introduction"
      className="mt-6 max-w-[76ch]"
      data-testid="docs-api-introduction"
    >
      <h2 id="api-introduction" className="text-fg text-body font-semibold">
        Introduction
      </h2>
      <div className="mt-3 flex flex-col gap-5">
        {sections.map((section) => (
          <section
            key={section.key}
            id={`intro-${section.key}`}
            aria-labelledby={`intro-${section.key}-heading`}
            data-intro-status={section.status}
            className="scroll-mt-24"
          >
            <h3
              id={`intro-${section.key}-heading`}
              className="text-fg text-small font-semibold"
            >
              {section.pageKey ? (
                <Link
                  href={`${pagesBase}/${section.pageKey
                    .split('/')
                    .map(encodeURIComponent)
                    .join('/')}`}
                  className="hover:underline"
                >
                  {section.title}
                </Link>
              ) : (
                section.title
              )}
            </h3>
            {section.status === 'documented' ? (
              <ul className="text-body mt-1 flex flex-col gap-1 leading-relaxed">
                {section.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted text-small mt-1 italic">
                {STATUS_TEXT[section.status]}
              </p>
            )}
          </section>
        ))}
      </div>
    </section>
  )
}
