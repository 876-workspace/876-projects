import Link from 'next/link'
import type { DocsPublicationDetail } from '@876/projects/contracts'

import {
  docsMenuItemHref,
  docsMenuLabel,
  type DocsTab,
} from '../docs-catalog.js'
import { publicationBase, publicationMenu } from '../docs-publications.js'
import { DocsReaderHeader } from './docs-reader-header.js'
import { DocsSetMenuNav } from './docs-set-menu.js'
import { DocsShell } from './docs-shell.js'
import { PageTitle } from '@/design-system/layout/page'
import { DocsApiIntroduction } from './docs-api-introduction.js'
import { DocsSdkUncovered } from './docs-sdk-reference.js'
import { DocsCoveragePanel } from './docs-coverage-panel.js'
import { DocsErrorReferenceTable } from './docs-error-reference.js'
import { DocsErrorDetail } from './docs-error-detail.js'

/**
 * One publication in reader mode (D02): the reader header with the
 * publication switcher, a sidebar built from the publication's page tree,
 * and a landing list of its pages.
 */
export function DocsPublicationView({
  publication,
  publications,
  base,
  projectName,
  canMaintain,
  errorCode,
}: {
  publication: DocsPublicationDetail
  /** Switcher entries for the project's publications. */
  publications: readonly DocsTab[]
  /** The Project's Docs home. */
  base: string
  projectName: string
  canMaintain: boolean
  /** Error reference only: open this code's page instead of the landing. */
  errorCode?: string
}) {
  const menu = publicationMenu(publication)
  const pagesBase = publicationBase(base, publication.slug)
  const errorEntry = errorCode
    ? publication.errors?.find((entry) => entry.code === errorCode)
    : undefined
  return (
    <>
      <DocsReaderHeader
        base={base}
        projectName={projectName}
        product={null}
        current={{
          key: publication.slug,
          label: publication.title,
          layerKey: publication.kind,
        }}
        sets={publications}
        canMaintain={canMaintain}
      />
      <DocsShell
        nav={
          <DocsSetMenuNav menu={menu} base={pagesBase} sets={publications} />
        }
        reference={menu.set.reference}
      >
        {errorEntry ? (
          <DocsErrorDetail entry={errorEntry} base={base} />
        ) : (
          <>
            <PageTitle>{publication.title}</PageTitle>
            {publication.description ? (
              <p className="text-fg-muted text-body mt-2 max-w-[76ch]">
                {publication.description}
              </p>
            ) : null}
            {publication.coverage ? (
              <DocsCoveragePanel
                counts={publication.coverage}
                maintainHref={
                  canMaintain
                    ? `${base}/maintain/coverage?publication=${encodeURIComponent(publication.kind)}`
                    : undefined
                }
              />
            ) : null}
            {publication.errors ? (
              <DocsErrorReferenceTable
                entries={publication.errors}
                publicationBase={pagesBase}
              />
            ) : null}
            {publication.introduction?.length ? (
              <DocsApiIntroduction
                sections={publication.introduction}
                pagesBase={pagesBase}
                errorReferenceHref={`${base}/error-reference`}
              />
            ) : null}
            {publication.setup?.length ? (
              <DocsApiIntroduction
                sections={publication.setup}
                pagesBase={pagesBase}
                heading="Set up"
                idPrefix="setup"
                errorReferenceHref={`${base}/error-reference`}
              />
            ) : null}
            {publication.uncoveredEndpoints?.length ? (
              <DocsSdkUncovered
                endpoints={publication.uncoveredEndpoints}
                base={base}
              />
            ) : null}
            {menu.groups.length === 0 ? (
              <p className="text-fg-muted text-small mt-3">No pages yet.</p>
            ) : (
              <div className="mt-4 flex flex-col gap-8">
                {menu.groups.map((group) => (
                  <section
                    key={group.key}
                    aria-labelledby={`group-${group.key}`}
                  >
                    <h3
                      id={`group-${group.key}`}
                      className="text-fg text-body font-semibold"
                    >
                      {group.title}
                    </h3>
                    <ul className="mt-2 flex flex-col gap-3">
                      {group.items.map((item) => (
                        <li
                          key={item.pageId}
                          data-depth={item.depth}
                          style={
                            item.depth > 0
                              ? { paddingLeft: `${item.depth}rem` }
                              : undefined
                          }
                        >
                          <Link
                            href={docsMenuItemHref(pagesBase, item)}
                            className="text-body focus-visible:outline-info rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2"
                          >
                            {docsMenuLabel(item)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </DocsShell>
    </>
  )
}
