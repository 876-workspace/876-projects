import Link from 'next/link'
import type { DocsNavPage, DocsPageDetail } from '@876/projects/contracts'
import { formatDateTime } from '@/features/projects/format-date'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'

import { buildDocsTree, docsPageHref, docsPrevNext } from '../docs-tree.js'
import { loadDocsNavEntities } from '../docs-unit-data.js'
import {
  codeExamplesFromFields,
  groupUnitPagesForNav,
  inferUnitKind,
  parseFieldsMarkdown,
  unitMetaFromPage,
  type DocsCodeExample,
  type DocsUnitMeta,
  type DocsUnitNavPage,
} from '../docs-units.js'
import { DocsCodePanel } from './docs-code-panel.js'
import { DocsUnitNav } from './docs-unit-nav.js'
import { DocsFields } from './docs-fields.js'
import { DocsSectionBody } from './docs-section-body.js'
import { DocsReference } from './docs-reference.js'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { docsPublicationLabel } from '@876/projects/docs-publication'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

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
  const [result, configResult] = await Promise.all([
    projects.docs.pages(orgId, projectId),
    projects.docs.projectConfig(orgId, projectId),
  ])
  if (result.error)
    return (
      <ProjectsNotice
        title="Docs are unavailable"
        description={result.error.message}
      />
    )
  if (result.data.length === 0)
    return (
      <ProjectsEmptyState
        title="No documentation yet"
        description="Docs build up as work is done on this project."
        action={
          canMaintain ? (
            <ProjectsButton href={`${base}/new`} variant="secondary">
              Create page
            </ProjectsButton>
          ) : null
        }
      />
    )
  // The authored home has an explicit stable identity. Category order never
  // decides the destination of the Docs root.
  const home = result.data.find((page) => page.key === 'docs-home')
  const authored = home
    ? await projects.docs.pageByKey(orgId, projectId, home.key)
    : null
  const categories = buildDocsTree(result.data).filter(
    (node) => node.page.id !== home?.id
  )
  const categoriesByTitle = new Map(
    categories.map((node) => [node.page.title.trim().toLocaleLowerCase(), node])
  )
  const configuredGroups = configResult.error
    ? []
    : configResult.data.categoryGroups
        .map((title) => ({
          title,
          node: categoriesByTitle.get(title.trim().toLocaleLowerCase()),
        }))
        .filter((group) => group.node !== undefined)
  const configuredTitles = new Set(
    configuredGroups.map(({ title }) => title.trim().toLocaleLowerCase())
  )
  const additionalCategories = categories.filter(
    (node) => !configuredTitles.has(node.page.title.trim().toLocaleLowerCase())
  )
  return (
    <div className="flex flex-col gap-8">
      {authored?.data ? (
        <DocsDetail detail={authored.data} />
      ) : (
        <h2 className="text-fg text-[22px] font-semibold">Documentation</h2>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {configuredGroups.map(({ title, node }) => (
          <section key={title} className="border-line rounded-lg border p-4">
            <h3 className="text-fg font-medium">
              {node ? (
                <Link
                  className={linkClass}
                  href={docsPageHref(base, node.page.key)}
                >
                  {title}
                </Link>
              ) : (
                title
              )}
            </h3>
            {node?.page.summary ? (
              <p className="text-fg-muted text-small mt-2">
                {node.page.summary}
              </p>
            ) : null}
            {node?.children.length ? (
              <ul className="text-small mt-3 flex flex-col gap-2">
                {node.children.map((child) => (
                  <li key={child.page.id}>
                    <Link
                      className={linkClass}
                      href={docsPageHref(base, child.page.key)}
                    >
                      {child.page.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted text-caption mt-2">
                No published pages in this category yet.
              </p>
            )}
          </section>
        ))}
        {additionalCategories.map(({ page, children }) => (
          <section key={page.id} className="border-line rounded-lg border p-4">
            <h3 className="text-fg font-medium">
              <Link className={linkClass} href={docsPageHref(base, page.key)}>
                {page.title}
              </Link>
            </h3>
            {page.summary ? (
              <p className="text-fg-muted text-small mt-2">{page.summary}</p>
            ) : null}
            {children.length ? (
              <ul className="text-small mt-3 flex flex-col gap-2">
                {children.map((child) => (
                  <li key={child.page.id}>
                    <Link
                      className={linkClass}
                      href={docsPageHref(base, child.page.key)}
                    >
                      {child.page.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
    </div>
  )
}

export async function DocsNavData({
  orgId,
  projectId,
  base,
  activeId,
}: {
  orgId: string
  projectId: string
  base: string
  activeId?: string
}) {
  const [result, entities] = await Promise.all([
    projects.docs.pages(orgId, projectId),
    loadDocsNavEntities(orgId, projectId),
  ])
  if (result.error)
    return (
      <ProjectsNotice
        title="Docs are unavailable"
        description={result.error.message}
      />
    )
  // The stable authored home is rendered at /docs, not as a second article
  // in the navigation tree. Its concept categories remain top-level here.
  const navPages = result.data.filter((page) => page.key !== 'docs-home')
  const unitPages: DocsUnitNavPage[] = []
  const handWritten = navPages.filter((page) => {
    const unit = unitMetaFromPage(page)
    if (!unit) return true
    unitPages.push({ ...page, unit })
    return false
  })
  const groups = groupUnitPagesForNav(unitPages, entities)
  const tree = buildDocsTree(handWritten)
  if (tree.length === 0 && groups.length === 0)
    return (
      <p className="text-fg-muted text-small px-2 py-1">No Docs pages yet.</p>
    )
  const renderNodes = (nodes: ReturnType<typeof buildDocsTree>) => (
    <ul className="flex flex-col gap-0.5">
      {nodes.map((node) => {
        const active = node.page.id === activeId
        const href = docsPageHref(base, node.page.key)
        const row = (
          <Link
            href={href}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'bg-fg/[0.08] text-fg text-small block flex-1 rounded-md px-2 py-1.5 font-medium'
                : 'text-fg-muted hover:bg-fg/[0.05] hover:text-fg text-small block flex-1 rounded-md px-2 py-1.5'
            }
          >
            {node.page.title}
            {node.page.incomplete ? (
              <span className="text-fg-muted text-tiny ml-2">Incomplete</span>
            ) : null}
          </Link>
        )
        if (node.children.length === 0) return <li key={node.page.id}>{row}</li>
        return (
          <li key={node.page.id}>
            <details
              open={active || hasActive(node.page, activeId, result.data)}
              className="group"
            >
              <summary className="flex cursor-pointer list-none items-center gap-0.5 [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden="true"
                  className="text-fg-muted text-tiny inline-block w-4 shrink-0 text-center transition-transform group-open:rotate-90"
                >
                  ▸
                </span>
                {row}
              </summary>
              <div className="border-fg/10 mt-0.5 ml-2 border-l pl-2">
                {renderNodes(node.children)}
              </div>
            </details>
          </li>
        )
      })}
    </ul>
  )
  return (
    <nav aria-label="Docs pages" className="min-w-0">
      {tree.length > 0 ? renderNodes(tree) : null}
      {groups.length > 0 ? (
        <DocsUnitNav groups={groups} base={base} activeId={activeId} />
      ) : null}
    </nav>
  )
}

function hasActive(
  page: DocsNavPage,
  activeId: string | undefined,
  pages: readonly DocsNavPage[]
): boolean {
  if (!activeId) return false
  const byId = new Map(pages.map((entry) => [entry.id, entry]))
  const visited = new Set<string>()
  let current = byId.get(activeId)?.parentPageId
  while (current && !visited.has(current)) {
    if (current === page.id) return true
    visited.add(current)
    current = byId.get(current)?.parentPageId
  }
  return false
}

function readerStabilityLine(detail: DocsPageDetail): string | null {
  const lifecycle =
    detail.page.lifecycle === 'deprecated'
      ? 'Deprecated'
      : detail.page.lifecycle === 'archived'
        ? 'Archived'
        : null
  // Audience is reader-visible only when it restricts the page beyond the
  // default project-member audience; "user" pages carry no extra meaning.
  const audience = detail.page.audience !== 'user' ? detail.page.audience : null
  if (!lifecycle && !audience) return null
  return [audience ? `Audience: ${audience}` : null, lifecycle]
    .filter(Boolean)
    .join(' · ')
}

type FieldsView = {
  fields: Record<string, unknown>
  kind: DocsUnitMeta['kind']
}

function fieldsViewOf(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): FieldsView | null {
  const section = detail.sections.find((entry) => entry.key === 'fields')
  if (!section?.bodyMarkdown) return null
  const parsed = parseFieldsMarkdown(section.bodyMarkdown)
  if (!parsed.ok) return null
  return {
    fields: parsed.fields,
    kind: unit?.kind ?? inferUnitKind(parsed.fields),
  }
}

/** Examples for the right-hand code panel (sdk-method and endpoint pages). */
export function docsCodeExamples(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsCodeExample[] {
  const view = fieldsViewOf(detail, unit)
  return view ? codeExamplesFromFields(view.kind, view.fields) : []
}

export function DocsPageAside({ examples }: { examples: DocsCodeExample[] }) {
  return <DocsCodePanel examples={examples} />
}

function DocsUnitStatus({
  unit,
  sources,
}: {
  unit: DocsUnitMeta | null | undefined
  sources: readonly string[]
}) {
  if (unit?.status === 'stub')
    return (
      <div className="mt-3">
        <ProjectsNotice
          tone="info"
          title="Not yet documented"
          description="This page fills in as agents change this code."
        >
          {sources.length > 0 ? (
            <ul className="text-fg-muted text-caption mt-1 font-mono">
              {sources.map((source) => (
                <li key={source}>{source}</li>
              ))}
            </ul>
          ) : null}
        </ProjectsNotice>
      </div>
    )
  if (unit?.status === 'draft')
    return (
      <span
        title="Verified when the change merges"
        className="bg-info-soft text-fg text-caption mt-2 inline-block rounded-full px-2 py-0.5 font-medium"
      >
        Draft
      </span>
    )
  if (unit?.status === 'stale')
    return (
      <span className="bg-warn-soft text-fg text-caption mt-2 inline-block rounded-full px-2 py-0.5 font-medium">
        Out of date
      </span>
    )
  return null
}

export function DocsDetail({
  detail,
  unit,
}: {
  detail: DocsPageDetail
  unit?: DocsUnitMeta | null
}) {
  const fieldsView = fieldsViewOf(detail, unit)
  const examples = fieldsView
    ? codeExamplesFromFields(fieldsView.kind, fieldsView.fields)
    : []
  const stability = readerStabilityLine(detail)
  const verifiedAt = Math.max(
    0,
    ...detail.sections.map(
      (section) => section.provenance?.verifiedAt ?? section.verifiedAt ?? 0
    )
  )
  const inferred = detail.sections.some(
    (section) => section.provenance?.origin === 'agent-inferred'
  )
  const possiblyStale = detail.sections.some((section) => section.possiblyStale)
  return (
    <article className="min-w-0">
      <header>
        {possiblyStale ? (
          <ProjectsNotice
            title="Needs attention"
            description="The software has changed since this documentation was verified."
          />
        ) : null}
        {detail.incomplete ? (
          <p className="text-fg-muted text-small">Incomplete</p>
        ) : null}
        {stability ? (
          <p className="text-fg-muted text-small">{stability}</p>
        ) : null}
        <DocsUnitStatus
          unit={unit}
          sources={detail.page.sourceReferences ?? []}
        />
        <h1 className="text-fg mt-1 text-[26px] leading-tight font-semibold tracking-tight">
          {detail.page.title}
        </h1>
        {detail.page.summary ? (
          <p className="text-fg-muted text-body mt-2 max-w-[68ch] leading-relaxed">
            {detail.page.summary}
          </p>
        ) : null}
      </header>
      <div className="mt-6 flex flex-col gap-10">
        {detail.sections.map((section) => (
          <section
            key={section.id}
            id={section.key}
            aria-labelledby={`${section.key}-heading`}
            className="scroll-mt-24"
          >
            <h2
              id={`${section.key}-heading`}
              className="text-fg text-[19px] font-semibold tracking-tight"
            >
              <a
                href={`#${section.key}`}
                className="focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {section.title}
              </a>
            </h2>
            {section.generated ? (
              <DocsReference
                generated={section.generated}
                errorsHref={docsPageHref(
                  `/projects/${encodeURIComponent(detail.page.projectId)}/docs`,
                  'api/errors'
                )}
              />
            ) : section.key === 'fields' && fieldsView ? (
              <>
                <DocsFields
                  fields={fieldsView.fields}
                  kind={fieldsView.kind}
                  omit={examples.length > 0 ? ['examples', 'example'] : []}
                />
                {examples.length > 0 ? (
                  <div className="mt-4 xl:hidden">
                    <DocsCodePanel examples={examples} />
                  </div>
                ) : null}
              </>
            ) : section.bodyMarkdown ? (
              <div className="mt-3">
                <DocsSectionBody markdown={section.bodyMarkdown} />
              </div>
            ) : null}
          </section>
        ))}
      </div>
      <footer className="text-fg-muted border-line text-small mt-10 border-t pt-4">
        <p>
          {verifiedAt
            ? `Last verified ${formatDateTime(verifiedAt)}`
            : `Updated ${formatDateTime(detail.page.updatedAt)}`}
          {inferred ? ' · Inferred' : ''}
          {detail.sections.length
            ? ` · ${docsPublicationLabel(detail.publication)}`
            : ''}
          {detail.sections.some(
            (section) =>
              section.provenance?.scope === 'orientation' &&
              section.provenance.reviewState === 'unreviewed'
          )
            ? ' · Orientation — unreviewed'
            : ''}
        </p>
      </footer>
    </article>
  )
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
    <section aria-label="Related concepts" className="mt-8">
      {docs.error ? (
        <ProjectsNotice
          title="Related documentation is unavailable"
          description={docs.error.message}
        />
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

export function DocsToc({ detail }: { detail: DocsPageDetail }) {
  if (detail.sections.length === 0) return null
  return (
    <nav aria-label="On this page" className="min-w-0">
      <p className="text-fg-muted text-caption px-2 font-medium tracking-wide uppercase">
        On this page
      </p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {detail.sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.key}`}
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small block rounded-md px-2 py-1 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {section.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export async function DocsPrevNext({
  orgId,
  projectId,
  base,
  currentId,
}: {
  orgId: string
  projectId: string
  base: string
  currentId: string
}) {
  const result = await projects.docs.pages(orgId, projectId)
  if (result.error || result.data.length === 0) return null
  const { prev, next } = docsPrevNext(
    result.data.filter((page) => page.key !== 'docs-home'),
    currentId
  )
  if (!prev && !next) return null
  return (
    <nav
      aria-label="Previous and next page"
      className="border-fg/10 mt-10 grid grid-cols-1 gap-3 border-t pt-6 sm:grid-cols-2"
    >
      {prev ? (
        <Link
          href={docsPageHref(base, prev.key)}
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
          href={docsPageHref(base, next.key)}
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
  const result = await projects.docs.search(orgId, projectId, query)
  if (result.error)
    return (
      <ProjectsNotice
        title="Docs search failed"
        description={result.error.message}
      />
    )
  if (result.data.items.length === 0)
    return (
      <ProjectsEmptyState
        title="No Docs matches"
        description={`Nothing in this project's Docs matches “${query}”.`}
      />
    )
  return (
    <ul className="flex flex-col gap-3">
      {result.data.items.map((item) => {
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
