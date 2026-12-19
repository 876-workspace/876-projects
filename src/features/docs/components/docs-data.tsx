import Link from 'next/link'
import type { DocsPageDetail, DocsSetMenu } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'

import {
  catalogHasPages,
  docsMenuItemHref,
  setMenuPrevNext,
} from '../docs-catalog.js'
import { docsPageHref } from '../docs-tree.js'
import { loadDocsCatalog, loadHiddenDocsPageIds } from '../docs-unit-data.js'
import { buildDocsPageView, type DocsPanelExample } from '../docs-page-view.js'
import { docsTieredTocEntries } from '../docs-tiers.js'
import type { DocsCodeExample, DocsUnitMeta } from '../docs-units.js'
import { extractPageMarkdocAsideExamples } from '../markdoc/extract-examples.js'
import { DocsFollowingCodePanel } from './docs-code-panel.js'
import { DocsProjectBlock } from './docs-project-block.js'
import { endpointSdkExamples } from '../docs-endpoint-contract.js'
import { sdkTypescriptExample } from '../docs-sdk-reference.js'
import { docsGeneratedCodeExamples } from './docs-reference.js'
import { DocsTocNav } from './docs-toc.js'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { buttonVariants } from '@/design-system/primitives/button'

export { DocsDetail } from './docs-detail.js'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

/**
 * The Project's Docs block (D27): its products and doc sets, Start here and
 * Reference rows. Empty state when no page is visible yet.
 */
export async function DocsHomeData({
  orgId,
  projectId,
  base,
  canMaintain,
}: {
  orgId: string
  projectId: string
  base: string
  canMaintain: boolean
}) {
  const result = await loadDocsCatalog(orgId, projectId)
  if (result.error || !result.data)
    return (
      <Callout tone="negative" role="alert" label="Docs are unavailable">
        {result.error?.message ?? 'Please try again.'}
      </Callout>
    )
  if (!catalogHasPages(result.data))
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No documentation yet</EmptyTitle>
          <EmptyDescription>
            Docs build up as work is done on this project.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {canMaintain ? (
            <Link
              href={`${base}/new`}
              className={buttonVariants({ variant: 'secondary' })}
            >
              Create page
            </Link>
          ) : null}
        </EmptyContent>
      </Empty>
    )
  return <DocsProjectBlock catalog={result.data} base={base} />
}

/** Examples for the right-hand code panel (sdk-method and endpoint pages). */
export function docsCodeExamples(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsCodeExample[] {
  return buildDocsPageView(detail, unit).examples
}

/**
 * Code-panel examples for a page, including generated `openapi` and
 * `mcp-tool-registry` snapshots so the server render shows the first
 * operation's examples without JS (spec §5.3).
 */
export function docsPagePanelExamples(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsPanelExample[] {
  const sdk = [
    ...sdkTypescriptExample(detail.sdk),
    ...endpointSdkExamples(detail.contract),
  ]
  const authored = buildDocsPageView(detail, unit).examples
  if (authored.length > 0) return [...authored, ...sdk]
  const markdocAside = extractPageMarkdocAsideExamples(detail)
  if (markdocAside.length > 0) return [...markdocAside, ...sdk]
  return [...docsGeneratedCodeExamples(detail), ...sdk]
}

export function DocsPageAside({
  examples,
}: {
  examples: readonly DocsPanelExample[]
}) {
  return <DocsFollowingCodePanel fallback={examples} />
}

/**
 * Reader-side entity context for a bound Docs page: the documented
 * concept, its parent ("Part of"), and related concepts. Maintainers get
 * published Docs links where available; diagnostics require Maintain access.
 */
export async function DocsEntityRelations({
  orgId,
  projectId,
  entityId,
  canMaintain,
}: {
  orgId: string
  projectId: string
  entityId: string
  canMaintain: boolean
}) {
  const [result, docs] = await Promise.all([
    projects.software.detail(orgId, projectId, entityId),
    projects.docs.pages(orgId, projectId),
  ])
  if (result.error) return null
  const { entity, relations } = result.data
  const maintainBase = `/projects/${encodeURIComponent(projectId)}/docs/maintain/entities`
  const entityHref = `${maintainBase}/${encodeURIComponent(entity.key)}`

  let parentName: string | null = null
  if (entity.parentEntityId) {
    const parent = await projects.software.retrieve(
      orgId,
      projectId,
      entity.parentEntityId
    )
    if (!parent.error) parentName = parent.data.name
  }

  const readerPages = docs.data ?? []
  const renderName = (
    name: string,
    href: string,
    relatedEntityId: string,
    relatedProjectId = projectId
  ) => {
    const page =
      relatedProjectId === projectId
        ? readerPages.find((page) => page.entityId === relatedEntityId)
        : undefined
    const destination = page
      ? docsPageHref(
          `/projects/${encodeURIComponent(projectId)}/docs`,
          page.key
        )
      : canMaintain
        ? href
        : null
    return destination ? (
      <Link href={destination} className={linkClass}>
        {name}
      </Link>
    ) : (
      <span className="text-fg">{name}</span>
    )
  }

  return (
    <section aria-labelledby="docs-related-heading" className="mt-8">
      <h2
        id="docs-related-heading"
        className="text-fg text-[19px] font-semibold tracking-tight"
      >
        Related
      </h2>
      {docs.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Related documentation is unavailable"
        >
          {docs.error.message}
        </Callout>
      ) : null}
      <p className="text-fg-muted text-small">
        Part of {renderName(entity.name, entityHref, entity.id)}
        {parentName ? <> · in {parentName}</> : null}
      </p>
      {relations.length ? (
        <ul className="text-small mt-2 flex flex-col gap-1">
          {relations.slice(0, 8).map((relation) => (
            <li key={relation.id} className="text-fg-muted">
              {relation.type}{' '}
              {renderName(
                relation.relatedEntity.name,
                `/projects/${encodeURIComponent(relation.otherProject?.id ?? projectId)}/docs/maintain/entities/${encodeURIComponent(relation.relatedEntity.key)}`,
                relation.relatedEntity.id,
                relation.otherProject?.id
              )}
              {relation.otherProject ? (
                <span
                  className="text-caption ml-1"
                  title={relation.otherProject.name}
                >
                  {relation.otherProject.key}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

export function DocsToc({
  detail,
  unit,
}: {
  detail: DocsPageDetail
  unit: DocsUnitMeta | null
}) {
  const entries = docsTieredTocEntries(detail, unit)
  return <DocsTocNav entries={entries} />
}

export function DocsPrevNext({
  menu,
  base,
  currentId,
}: {
  menu: DocsSetMenu
  base: string
  currentId: string
}) {
  const { prev, next } = setMenuPrevNext(menu, currentId)
  if (!prev && !next) return null
  return (
    <nav
      aria-label="Previous and next page"
      className="border-fg/10 mt-10 grid grid-cols-1 gap-3 border-t pt-6 sm:grid-cols-2"
    >
      {prev ? (
        <Link
          href={docsMenuItemHref(base, prev)}
          className="text-fg-muted hover:text-fg text-small"
        >
          <span aria-hidden="true">← </span>Previous
          <span className="text-fg text-body mt-0.5 block font-medium">
            {prev.title}
          </span>
          {prev.summary ? (
            <span className="text-fg-muted text-caption mt-0.5 line-clamp-2 block">
              {prev.summary}
            </span>
          ) : null}
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link
          href={docsMenuItemHref(base, next)}
          className="text-fg-muted hover:text-fg text-small text-right"
        >
          Next<span aria-hidden="true"> →</span>
          <span className="text-fg text-body mt-0.5 block font-medium">
            {next.title}
          </span>
          {next.summary ? (
            <span className="text-fg-muted text-caption mt-0.5 line-clamp-2 block">
              {next.summary}
            </span>
          ) : null}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  )
}

export async function DocsSearchResults({
  orgId,
  projectId,
  base,
  query,
}: {
  orgId: string
  projectId: string
  base: string
  query: string
}) {
  const [result, hidden] = await Promise.all([
    projects.docs.search(orgId, projectId, query),
    loadHiddenDocsPageIds(orgId, projectId),
  ])
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Docs search failed">
        {result.error.message}
      </Callout>
    )
  const items = result.data.items.filter((item) => !hidden.has(item.pageId))
  if (items.length === 0)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No Docs matches</EmptyTitle>
          <EmptyDescription>{`Nothing in this project's Docs matches “${query}”.`}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const href = item.sectionKey
          ? `${docsPageHref(base, item.pageKey)}#${item.sectionKey}`
          : docsPageHref(base, item.pageKey)
        return (
          <li key={`${item.pageId}:${item.sectionId ?? ''}`}>
            <Link
              href={href}
              className={`${linkClass} text-heading font-medium`}
            >
              {item.sectionTitle ?? item.pageTitle}
            </Link>
            <p className="text-fg-muted text-small mt-0.5">
              {item.pageTitle}
              {item.sectionTitle
                ? ` · ${item.pageKey}`
                : ` · ${item.pageKey}`}{' '}
              ·{' '}
              {item.match === 'title'
                ? 'title match'
                : item.match === 'summary'
                  ? 'summary match'
                  : item.match === 'section-title'
                    ? 'section match'
                    : 'text match'}
            </p>
            {item.pageSummary ? (
              <p className="text-fg-muted text-small mt-1 line-clamp-2">
                {item.pageSummary}
              </p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
