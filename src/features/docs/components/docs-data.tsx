import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocsPageDetail, DocsSetMenu } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'

import {
  catalogHasPages,
  docsMenuItemHref,
  setMenuPrevNext,
} from '../docs-catalog.js'
import { docsPageHref } from '../docs-tree.js'
import { loadDocsCatalog, loadHiddenDocsPageIds } from '../docs-unit-data.js'
import { docsPageMarkdown } from '../docs-markdown.js'
import {
  buildDocsPageView,
  docsStoredFields,
  isEmptyDocsValue,
  type DocsPageView,
  type DocsViewBlock,
} from '../docs-page-view.js'
import {
  buildDocsTieredView,
  docsStatusDot,
  docsTieredTocEntries,
} from '../docs-tiers.js'
import {
  docsFeatureKeys,
  type DocsFeatureLinkField,
} from '../docs-feature-data.js'
import {
  unitMetaFromPage,
  type DocsCodeExample,
  type DocsKeyReferences,
  type DocsUnitMeta,
} from '../docs-units.js'
import { maintainPageHref } from '@/features/projects/docs/maintain-page-href'
import { DocsCodePanel } from './docs-code-panel.js'
import { DocsPageActions } from './docs-page-actions.js'
import { DocsProjectBlock } from './docs-project-block.js'
import { DocsFields } from './docs-fields.js'
import { DocsFeatureLinks } from './docs-feature-links.js'
import { DocsSectionBody } from './docs-section-body.js'
import {
  DocsEndpointAuth,
  DocsEndpointCall,
  DocsReference,
  DocsReferenceFields,
} from './docs-reference.js'
import { DocsStatusDot } from './docs-trust-line.js'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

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
      <ProjectsNotice
        title="Docs are unavailable"
        description={result.error?.message ?? 'Please try again.'}
      />
    )
  if (!catalogHasPages(result.data))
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
  return <DocsProjectBlock catalog={result.data} base={base} />
}

/** Examples for the right-hand code panel (sdk-method and endpoint pages). */
export function docsCodeExamples(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsCodeExample[] {
  return buildDocsPageView(detail, unit).examples
}

export function DocsPageAside({ examples }: { examples: DocsCodeExample[] }) {
  return <DocsCodePanel examples={examples} />
}

const EXAMPLE_FIELDS = ['examples', 'example'] as const

function DocsSectionHeading({
  id,
  title,
  level = 2,
}: {
  id: string
  title: string
  level?: 2 | 3
}) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <Heading
      id={`${id}-heading`}
      className={
        level === 2
          ? 'text-fg text-[19px] font-semibold tracking-tight'
          : 'text-fg text-body font-semibold'
      }
    >
      <a
        href={`#${id}`}
        className="focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {title}
      </a>
    </Heading>
  )
}

function DocsProse({
  section,
  projectId,
}: {
  section: DocsPageDetail['sections'][number]
  projectId: string
}) {
  if (section.generated)
    return (
      <DocsReference
        generated={section.generated}
        errorsHref={docsPageHref(
          `/projects/${encodeURIComponent(projectId)}/docs`,
          'api/errors'
        )}
      />
    )
  return section.bodyMarkdown ? (
    <div className="mt-3">
      <DocsSectionBody markdown={section.bodyMarkdown} />
    </div>
  ) : null
}

/** The page title, with the maintainer's status dot beside it (D04). */
function DocsTitle({
  detail,
  unit,
  canMaintain,
}: {
  detail: DocsPageDetail
  unit: DocsUnitMeta | null | undefined
  canMaintain: boolean
}) {
  const dot = canMaintain
    ? docsStatusDot(detail, unit, docsStoredFields(detail, unit).fields.status)
    : null
  return (
    <h1 className="text-fg min-w-0 text-[26px] leading-tight font-semibold tracking-tight">
      {detail.page.title}
      {dot ? (
        <>
          {' '}
          <DocsStatusDot
            tone={dot.tone}
            text={dot.text}
            href={maintainPageHref(
              `/projects/${encodeURIComponent(detail.page.projectId)}/docs`,
              detail.page.key
            )}
          />
        </>
      ) : null}
    </h1>
  )
}

function DocsTombstone({
  detail,
  unit,
  canMaintain,
}: {
  detail: DocsPageDetail
  unit: DocsUnitMeta | null | undefined
  canMaintain: boolean
}) {
  return (
    <article className="min-w-0">
      <div className="mt-1">
        <DocsTitle detail={detail} unit={unit} canMaintain={canMaintain} />
      </div>
      <p className="text-fg-muted text-body mt-2">
        This page was archived on {formatDate(detail.page.updatedAt)}.
      </p>
      <p className="text-small mt-4">
        <Link
          className={linkClass}
          href={`/projects/${encodeURIComponent(detail.page.projectId)}/docs`}
        >
          Docs
        </Link>
      </p>
    </article>
  )
}

/**
 * "How it's built" (D05): the `detail` tier, closed by default, for everyone.
 * Keys, code locations and permission keys are shown here as written.
 */
function DocsHowItsBuilt({
  blocks,
  kind,
  base,
  projectId,
}: {
  blocks: DocsViewBlock[]
  kind: DocsPageView['kind']
  base: string
  projectId: string
}) {
  if (blocks.length === 0) return null
  const single = blocks.length === 1 && blocks[0]!.title === "How it's built"
  return (
    <details
      className="group border-line mt-10 border-t pt-4"
      data-testid="docs-how-its-built"
    >
      <summary className="text-fg cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="mr-1 inline-block transition-transform group-open:rotate-90"
        >
          ▸
        </span>
        {"How it's built"}
      </summary>
      <div className="mt-3 flex flex-col gap-6">
        {blocks.map((block) => (
          <section
            key={block.id}
            id={block.id}
            aria-labelledby={single ? undefined : `${block.id}-heading`}
            className="scroll-mt-24"
          >
            {single ? null : (
              <DocsSectionHeading id={block.id} title={block.title} level={3} />
            )}
            {Object.keys(block.fields).length > 0 ? (
              <DocsFields
                fields={block.fields}
                kind={kind}
                only={Object.keys(block.fields)}
                base={base}
                sectionTitle={block.title}
                tier="detail"
              />
            ) : null}
            {block.prose ? (
              <DocsProse section={block.prose} projectId={projectId} />
            ) : null}
          </section>
        ))}
      </div>
    </details>
  )
}

export function DocsDetail({
  detail,
  unit,
  linkedFields = {},
  canMaintain = false,
  references,
}: {
  detail: DocsPageDetail
  unit?: DocsUnitMeta | null
  linkedFields?: Partial<Record<DocsFeatureLinkField, ReactNode>>
  /** Whether the viewer has `docs.maintain`: only then the status dot shows. */
  canMaintain?: boolean
  /** Page titles by unit key, so keys in fields read as page names (D05). */
  references?: DocsKeyReferences
}) {
  unit = unit ?? unitMetaFromPage(detail.page)
  if (detail.page.lifecycle === 'archived')
    return (
      <DocsTombstone detail={detail} unit={unit} canMaintain={canMaintain} />
    )
  const view = buildDocsTieredView(detail, unit)
  const { kind } = view
  const projectId = detail.page.projectId
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  const updatedAt = Math.max(
    detail.page.updatedAt,
    ...detail.sections.map(
      (section) => section.provenance?.verifiedAt ?? section.verifiedAt ?? 0
    )
  )
  const hasExamples = view.examples.length > 0
  const codeBlockId =
    (kind === 'sdk-resource'
      ? view.blocks.find((block) => block.title === 'The object')?.id
      : kind === 'data-model'
        ? view.blocks.find((block) => block.title === 'Fields')?.id
        : undefined) ?? view.blocks[0]?.id
  return (
    <article
      data-columns={hasExamples ? '2' : '1'}
      className={hasExamples ? 'min-w-0' : 'w-full min-w-0'}
    >
      <header>
        {detail.page.lifecycle === 'deprecated' ? (
          <p
            role="note"
            className="border-line text-fg-muted text-small mb-3 rounded-md border px-3 py-2"
          >
            Deprecated
          </p>
        ) : null}
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <DocsTitle detail={detail} unit={unit} canMaintain={canMaintain} />
            <DocsEndpointCall lede={view.lede} />
          </div>
          <DocsPageActions
            markdown={docsPageMarkdown(detail, unit)}
            markdownHref={docsPageHref(
              `/api/projects/${encodeURIComponent(projectId)}/docs/markdown`,
              detail.page.key
            )}
          />
        </div>
        {detail.page.summary ? (
          <p
            className="text-fg-muted text-body mt-2 max-w-[68ch] leading-relaxed"
            data-testid="docs-summary"
          >
            {detail.page.summary}
          </p>
        ) : null}
        <DocsEndpointAuth lede={view.lede} />
      </header>
      <div className="mt-6 flex flex-col gap-10">
        {view.blocks.map((block) => (
          <section
            key={block.id}
            id={block.id}
            aria-labelledby={`${block.id}-heading`}
            className="scroll-mt-24"
          >
            <div data-column="centre">
              <DocsSectionHeading id={block.id} title={block.title} />
              {'purpose' in block.fields ? (
                <p className="text-body mt-3 leading-relaxed">
                  {String(block.fields.purpose)}
                </p>
              ) : null}
              {kind === 'feature'
                ? (['businessRules', 'dependsOn'] as const).map((name) =>
                    !isEmptyDocsValue(block.fields[name]) ? (
                      <div key={name}>
                        {linkedFields[name] ?? (
                          <DocsFeatureLinks
                            name={name}
                            keys={docsFeatureKeys(block.fields[name])}
                            base={base}
                          />
                        )}
                      </div>
                    ) : null
                  )
                : null}
              {Object.keys(block.fields).some(
                (name) =>
                  name !== 'purpose' &&
                  (kind !== 'feature' ||
                    (name !== 'businessRules' && name !== 'dependsOn'))
              ) ? (
                <DocsReferenceFields
                  fields={block.fields}
                  kind={kind}
                  omit={[
                    'purpose',
                    ...(hasExamples ? EXAMPLE_FIELDS : []),
                    ...(kind === 'feature'
                      ? ['businessRules', 'dependsOn']
                      : []),
                  ]}
                  only={Object.keys(block.fields)}
                  base={base}
                  sectionTitle={block.title}
                  references={references}
                />
              ) : null}
              {block.prose ? (
                <DocsProse section={block.prose} projectId={projectId} />
              ) : null}
            </div>
            {hasExamples && block.id === codeBlockId ? (
              <div className="mt-4 xl:hidden" data-column="right">
                <DocsCodePanel examples={view.examples} />
              </div>
            ) : null}
          </section>
        ))}
        {hasExamples && !codeBlockId ? (
          <div className="mt-4 xl:hidden" data-column="right">
            <DocsCodePanel examples={view.examples} />
          </div>
        ) : null}
        {view.extras.map((section) => (
          <section
            key={section.id}
            id={section.key}
            aria-labelledby={`${section.key}-heading`}
            className="scroll-mt-24"
          >
            <DocsSectionHeading id={section.key} title={section.title} />
            <DocsProse section={section} projectId={projectId} />
          </section>
        ))}
      </div>
      <DocsHowItsBuilt
        blocks={[
          ...view.built,
          ...view.superseded.map((section) => ({
            id: section.key,
            title: section.title,
            fields: {},
            prose: section,
          })),
        ]}
        kind={kind}
        base={base}
        projectId={projectId}
      />
      <footer className="text-fg-muted border-line text-small mt-10 border-t pt-4">
        <p>Updated {formatDate(updatedAt)}</p>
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
    <section aria-labelledby="docs-related-heading" className="mt-8">
      <h2
        id="docs-related-heading"
        className="text-fg text-[19px] font-semibold tracking-tight"
      >
        Related
      </h2>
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

export function DocsToc({
  detail,
  unit,
}: {
  detail: DocsPageDetail
  unit: DocsUnitMeta | null
}) {
  const entries = docsTieredTocEntries(detail, unit)
  if (entries.length === 0) return null
  return (
    <nav aria-label="On this page" className="min-w-0">
      <p className="text-fg-muted text-caption px-2 font-medium tracking-wide uppercase">
        On this page
      </p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {entries.map((entry) => (
          <li key={entry.id}>
            <a
              href={`#${entry.id}`}
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small block rounded-md px-2 py-1 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {entry.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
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
      <ProjectsNotice
        title="Docs search failed"
        description={result.error.message}
      />
    )
  const items = result.data.items.filter((item) => !hidden.has(item.pageId))
  if (items.length === 0)
    return (
      <ProjectsEmptyState
        title="No Docs matches"
        description={`Nothing in this project's Docs matches “${query}”.`}
      />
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
