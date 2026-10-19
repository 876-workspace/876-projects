import Link from 'next/link'
import { Markdown } from '@876/ui/markdown'
import type { DocsNavPage, DocsPageDetail } from '@876/projects/contracts'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'
import { formatDateTime } from '@876/projects-ui/format-date'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'

import { buildDocsTree, docsPageHref, docsPrevNext } from '../docs-tree'
import { DocsReference } from './docs-reference'
import { SoftwareSeedAction } from './software-seed-action'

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
        title="No Docs pages yet"
        description="Seed the software map from the repository, then document the first concept."
        action={
          canMaintain ? <SoftwareSeedAction projectId={projectId} /> : null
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
    : configResult.data.categoryGroups.map((title) => ({
        title,
        node: categoriesByTitle.get(title.trim().toLocaleLowerCase()),
      }))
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
              <p className="text-fg-muted mt-2 text-[13px]">
                {node.page.summary}
              </p>
            ) : null}
            {node?.children.length ? (
              <ul className="mt-3 flex flex-col gap-2 text-[13px]">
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
              <p className="text-fg-muted mt-2 text-[12px]">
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
              <p className="text-fg-muted mt-2 text-[13px]">{page.summary}</p>
            ) : null}
            {children.length ? (
              <ul className="mt-3 flex flex-col gap-2 text-[13px]">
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

function generatedLabel(owner: string): string {
  if (owner === 'hybrid') return 'Hybrid'
  if (owner === 'authored') return 'Authored'
  const source = owner.slice('generated-'.length)
  return `Generated ${source}`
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
  const result = await projects.docs.pages(orgId, projectId)
  if (result.error)
    return (
      <ProjectsNotice
        title="Docs are unavailable"
        description={result.error.message}
      />
    )
  // The stable authored home is rendered at /docs, not as a second article
  // in the navigation tree. Its concept categories remain top-level here.
  const tree = buildDocsTree(
    result.data.filter((page) => page.key !== 'docs-home')
  )
  if (tree.length === 0)
    return (
      <p className="text-fg-muted px-2 py-1 text-[13px]">No Docs pages yet.</p>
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
                ? 'bg-fg/[0.08] text-fg block flex-1 rounded-md px-2 py-1.5 text-[13px] font-medium'
                : 'text-fg-muted hover:bg-fg/[0.05] hover:text-fg block flex-1 rounded-md px-2 py-1.5 text-[13px]'
            }
          >
            {node.page.title}
            {node.page.incomplete ? (
              <span className="text-fg-muted ml-2 text-[11px]">Incomplete</span>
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
                  className="text-fg-muted inline-block w-4 shrink-0 text-center text-[11px] transition-transform group-open:rotate-90"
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
      {renderNodes(tree)}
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

export function DocsDetail({ detail }: { detail: DocsPageDetail }) {
  const stability = readerStabilityLine(detail)
  return (
    <article className="min-w-0">
      <header>
        {detail.incomplete ? (
          <p className="text-fg-muted text-[12.5px]">Incomplete</p>
        ) : null}
        {stability ? (
          <p className="text-fg-muted text-[12.5px]">{stability}</p>
        ) : null}
        <h1 className="text-fg mt-1 text-[26px] leading-tight font-semibold tracking-tight">
          {detail.page.title}
        </h1>
        {detail.page.summary ? (
          <p className="text-fg-muted mt-2 max-w-[68ch] text-[14.5px] leading-relaxed">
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
              <DocsReference generated={section.generated} />
            ) : section.bodyMarkdown ? (
              <div className="mt-3">
                <Markdown
                  content={normalizeDocumentNewlines(section.bodyMarkdown)}
                />
              </div>
            ) : null}
          </section>
        ))}
      </div>
      <footer className="text-fg-muted border-line mt-10 border-t pt-4 text-[12.5px]">
        <p>Updated {formatDateTime(detail.page.updatedAt)}</p>
        <details className="mt-2">
          <summary className="cursor-pointer">Source and freshness</summary>
          {detail.page.sourceReferences?.length ? (
            <ul className="mt-3 flex flex-col gap-1">
              {detail.page.sourceReferences.map((source) => (
                <li key={source}>
                  <code className="break-all">{source}</code>
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="mt-2 flex flex-col gap-2">
            {detail.sections.map((section) => (
              <li key={section.id}>
                {section.title}: {generatedLabel(section.owner)}
                {section.generated ? (
                  <span className="ml-2 font-mono break-all">
                    {section.generated.verifiedSha
                      ? `Reference verified at ${section.generated.verifiedSha}`
                      : 'Reference verification unavailable'}
                  </span>
                ) : null}
                {section.verifiedRevision &&
                section.verifiedRevision !== section.generated?.verifiedSha ? (
                  <span className="ml-2 font-mono break-all">
                    {section.generated
                      ? `Authored prose reviewed at ${section.verifiedRevision}`
                      : `Reviewed at ${section.verifiedRevision}`}
                  </span>
                ) : null}
                {section.verifiedAt !== null
                  ? ` · verified ${formatDateTime(section.verifiedAt)}`
                  : ''}
              </li>
            ))}
          </ul>
        </details>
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
  const renderName = (name: string, href: string, relatedEntityId: string) => {
    const page = readerPages.find((page) => page.entityId === relatedEntityId)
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
      <p className="text-fg-muted text-[12.5px]">
        Part of {renderName(entity.name, entityHref, entity.id)}
        {parentName ? <> · in {parentName}</> : null}
      </p>
      {relations.length ? (
        <ul className="mt-2 flex flex-col gap-1 text-[12.5px]">
          {relations.slice(0, 8).map((relation) => (
            <li key={relation.id} className="text-fg-muted">
              {relation.type}{' '}
              {renderName(
                relation.relatedEntity.name,
                `${maintainBase}/${encodeURIComponent(relation.relatedEntity.key)}`,
                relation.relatedEntity.id
              )}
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
      <p className="text-fg-muted px-2 text-[12px] font-medium tracking-wide uppercase">
        On this page
      </p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {detail.sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.key}`}
              className="focus-visible:outline-info text-fg-muted hover:text-fg block rounded-md px-2 py-1 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2"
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
          className="text-fg-muted hover:text-fg text-[13.5px]"
        >
          <span aria-hidden="true">← </span>Previous
          <span className="text-fg mt-0.5 block text-[14.5px] font-medium">
            {prev.title}
          </span>
          {prev.summary ? (
            <span className="text-fg-muted mt-0.5 line-clamp-2 block text-[12px]">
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
          className="text-fg-muted hover:text-fg text-right text-[13.5px]"
        >
          Next<span aria-hidden="true"> →</span>
          <span className="text-fg mt-0.5 block text-[14.5px] font-medium">
            {next.title}
          </span>
          {next.summary ? (
            <span className="text-fg-muted mt-0.5 line-clamp-2 block text-[12px]">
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
              className={`${linkClass} text-[15px] font-medium`}
            >
              {item.sectionTitle ?? item.pageTitle}
            </Link>
            <p className="text-fg-muted mt-0.5 text-[12.5px]">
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
              <p className="text-fg-muted mt-1 line-clamp-2 text-[13px]">
                {item.pageSummary}
              </p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
