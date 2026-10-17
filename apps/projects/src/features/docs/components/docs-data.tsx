import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Markdown } from '@876/ui/markdown'
import type { DocsNavPage, DocsPageDetail } from '@876/projects/contracts'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'
import { formatDateTime } from '@876/projects-ui/format-date'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'

import { buildDocsTree, docsPageHref, docsPrevNext } from '../docs-tree'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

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
  const tree = buildDocsTree(result.data)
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

export function DocsDetail({ detail }: { detail: DocsPageDetail }) {
  return (
    <article className="min-w-0">
      <header>
        <p className="text-fg-muted text-[12.5px]">
          {detail.page.mode} · {detail.page.audience}
          {detail.page.lifecycle !== 'active'
            ? ` · ${detail.page.lifecycle}`
            : ''}
        </p>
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
              <a href={`#${section.key}`} className="hover:underline">
                {section.title}
              </a>
            </h2>
            <p className="text-fg-muted mt-1 text-[12.5px]">
              {generatedLabel(section.owner)} · v{section.version}
              {section.verifiedAt !== null
                ? ` · verified ${formatDateTime(section.verifiedAt)}`
                : ''}
            </p>
            {section.bodyMarkdown ? (
              <div className="mt-3">
                <Markdown
                  content={normalizeDocumentNewlines(section.bodyMarkdown)}
                />
              </div>
            ) : null}
          </section>
        ))}
      </div>
    </article>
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
              className="text-fg-muted hover:text-fg block rounded-md px-2 py-1 text-[13px]"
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
  const { prev, next } = docsPrevNext(result.data, currentId)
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
          </li>
        )
      })}
    </ul>
  )
}
