import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocsPageDetail } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import { maintainPageHref } from '@/features/projects/docs/maintain-page-href'

import { docsPageHref } from '../docs-tree.js'
import {
  layerForDocSet,
  layerForUnitKind,
  type DocsLayerKey,
} from '../docs-layers.js'
import { docsMarkdownHref, docsPageMarkdown } from '../docs-markdown.js'
import {
  docsStoredFields,
  isEmptyDocsValue,
  type DocsPageView,
  type DocsViewBlock,
} from '../docs-page-view.js'
import { buildDocsTieredView, docsStatusDot } from '../docs-tiers.js'
import {
  unitMetaFromPage,
  type DocsKeyReferences,
  type DocsUnitMeta,
} from '../docs-units.js'
import { extractPageMarkdocAsideExamples } from '../markdoc/extract-examples.js'
import { DocsCodePanel } from './docs-code-panel.js'
import {
  DocsEndpointErrors,
  DocsEndpointGap,
} from './docs-endpoint-contract.js'
import { endpointGaps, hasStoredErrors } from '../docs-endpoint-contract.js'
import { DocsSdkMethod, DocsSdkType } from './docs-sdk-reference.js'
import { DocsBuiltDisclosure } from './docs-layer-context.js'
import { DocsPageActions } from './docs-page-actions.js'
import { DocsFields } from './docs-fields.js'
import {
  DocsFeatureLinks,
  docsFeatureKeys,
  type DocsFeatureLinkField,
} from './docs-feature-links.js'
import { DocsSectionBody } from './docs-section-body.js'
import {
  DocsEndpointAuth,
  DocsEndpointCall,
  DocsReference,
  DocsReferenceFields,
} from './docs-reference.js'
import { DocsScrollSection } from './docs-scroll-context.js'
import { PageTitle } from '@/design-system/layout/page'
import { DocsStatusDot } from './docs-trust-line.js'

/*
 * The article of one Docs page. This module holds no server-only imports: the
 * continuous reference reader renders it in the browser for sections it loads
 * while the reader scrolls (spec §5.2), the same way the server renders the
 * first ones.
 */

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

const EXAMPLE_FIELDS = ['examples', 'example'] as const

/** Stored fields the discovered SDK contract already shows (D05). */
const SDK_CONTRACT_FIELDS = {
  'sdk-method': ['signature', 'parameters', 'returns', 'delivery', 'endpoint'],
  type: ['properties', 'members', 'typeKind', 'discriminator'],
} as const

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
  pageKey,
  idPrefix = '',
  canMaintain = false,
  references,
  hasAsidePanel = false,
  pageLayer,
}: {
  section: DocsPageDetail['sections'][number]
  projectId: string
  pageKey: string
  idPrefix?: string
  canMaintain?: boolean
  references?: DocsKeyReferences
  hasAsidePanel?: boolean
  pageLayer?: DocsLayerKey
}) {
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  if (section.generated)
    return (
      <DocsReference
        generated={section.generated}
        errorsHref={docsPageHref(base, 'api/errors')}
        pageHref={docsPageHref(base, pageKey)}
        idPrefix={idPrefix}
      />
    )
  return section.bodyMarkdown ? (
    <div className="mt-3">
      <DocsSectionBody
        markdown={section.bodyMarkdown}
        docsBase={base}
        projectId={projectId}
        canMaintain={canMaintain}
        references={references}
        hasAsidePanel={hasAsidePanel}
        pageLayer={pageLayer}
      />
    </div>
  ) : null
}

/** The page title, with the maintainer's status dot beside it (D04). */
function DocsTitle({
  detail,
  unit,
  canMaintain,
  headingLevel = 1,
}: {
  detail: DocsPageDetail
  unit: DocsUnitMeta | null | undefined
  canMaintain: boolean
  headingLevel?: 1 | 2
}) {
  const dot = canMaintain
    ? docsStatusDot(detail, unit, docsStoredFields(detail, unit).fields.status)
    : null
  const dotNode = dot ? (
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
  ) : null

  if (headingLevel === 1) {
    return (
      <PageTitle>
        {detail.page.title}
        {dotNode}
      </PageTitle>
    )
  }

  return (
    <h2 className="text-fg min-w-0 text-[26px] leading-tight font-semibold tracking-tight">
      {detail.page.title}
      {dotNode}
    </h2>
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
 * "How it's built" (D05, spec §3 & §5.4): the `detail` tier, closed by default
 * in "Using it" mode and automatically opened in "How it's built" mode.
 * Keys, code locations and permission keys are shown here as written.
 */
function DocsHowItsBuilt({
  blocks,
  kind,
  base,
  projectId,
  pageKey,
  idPrefix,
  canMaintain,
  references,
  pageLayer,
}: {
  blocks: DocsViewBlock[]
  kind: DocsPageView['kind']
  base: string
  projectId: string
  pageKey: string
  idPrefix: string
  canMaintain: boolean
  references?: DocsKeyReferences
  pageLayer?: DocsLayerKey
}) {
  if (blocks.length === 0) return null
  const single = blocks.length === 1 && blocks[0]!.title === "How it's built"
  return (
    <DocsBuiltDisclosure
      testId="docs-how-its-built"
      summary="How it's built"
      className="group border-line mt-10 border-t pt-4"
      summaryClassName="text-fg cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden"
    >
      <div className="mt-3 flex flex-col gap-6">
        {blocks.map((block) => {
          const id = `${idPrefix}${block.id}`
          return (
            <section
              key={block.id}
              id={id}
              aria-labelledby={single ? undefined : `${id}-heading`}
              className="scroll-mt-24"
            >
              {single ? null : (
                <DocsSectionHeading id={id} title={block.title} level={3} />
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
                <DocsProse
                  section={block.prose}
                  projectId={projectId}
                  pageKey={pageKey}
                  idPrefix={idPrefix}
                  canMaintain={canMaintain}
                  references={references}
                  pageLayer={pageLayer}
                />
              ) : null}
            </section>
          )
        })}
      </div>
    </DocsBuiltDisclosure>
  )
}

/**
 * One block of the article. On a page read on its own each block is a
 * scroll-spy section, so "On this page" follows it; inside the continuous
 * reference reader only pages and operations are sections, so blocks are
 * plain.
 */
function DocsBlockSection({
  id,
  title,
  spy,
  children,
}: {
  id: string
  title: string
  spy: boolean
  children: ReactNode
}) {
  return spy ? (
    <DocsScrollSection
      id={id}
      title={title}
      depth={2}
      labelledBy={`${id}-heading`}
      className="scroll-mt-24"
    >
      {children}
    </DocsScrollSection>
  ) : (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24">
      {children}
    </section>
  )
}

export function DocsDetail({
  detail,
  unit,
  linkedFields = {},
  canMaintain = false,
  references,
  continuous,
}: {
  detail: DocsPageDetail
  unit?: DocsUnitMeta | null
  linkedFields?: Partial<Record<DocsFeatureLinkField, ReactNode>>
  /** Whether the viewer has `docs.maintain`: only then the status dot shows. */
  canMaintain?: boolean
  /** Page titles by unit key, so keys in fields read as page names (D05). */
  references?: DocsKeyReferences
  /**
   * Set inside the continuous reference reader (spec §5.2): blocks are not
   * scroll-spy sections, and their ids take `idPrefix` so several pages can
   * share the DOM (empty for the deep-linked page, whose `#block` links keep
   * working). Adjacent pages (`isPrimary === false`) render their title as
   * `<h2>` so the document keeps one `<h1>`.
   */
  continuous?: { idPrefix: string; isPrimary?: boolean }
}) {
  unit = unit ?? unitMetaFromPage(detail.page)
  if (detail.page.lifecycle === 'archived')
    return (
      <DocsTombstone detail={detail} unit={unit} canMaintain={canMaintain} />
    )
  const view = buildDocsTieredView(detail, unit)
  const { kind } = view
  const projectId = detail.page.projectId
  const pageKey = detail.page.key
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  const idPrefix = continuous?.idPrefix ?? ''
  const headingLevel = continuous && continuous.isPrimary === false ? 2 : 1
  const spy = !continuous
  const updatedAt = Math.max(
    detail.page.updatedAt,
    ...detail.sections.map(
      (section) => section.provenance?.verifiedAt ?? section.verifiedAt ?? 0
    )
  )
  const pageLayer: DocsLayerKey = detail.placement?.set.key
    ? layerForDocSet(detail.placement.set.key)
    : layerForUnitKind(kind)
  const hasFieldExamples = view.examples.length > 0
  const hasMarkdocAside = extractPageMarkdocAsideExamples(detail).length > 0
  const hasAsidePanel = hasFieldExamples || hasMarkdocAside
  const codeBlockId =
    (kind === 'sdk-resource'
      ? view.blocks.find((block) => block.title === 'The object')?.id
      : kind === 'data-model'
        ? view.blocks.find((block) => block.title === 'Fields')?.id
        : undefined) ?? view.blocks[0]?.id
  return (
    <article
      data-columns={hasAsidePanel ? '2' : '1'}
      className={hasAsidePanel ? 'min-w-0' : 'w-full min-w-0'}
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
            <DocsTitle
              detail={detail}
              unit={unit}
              canMaintain={canMaintain}
              headingLevel={headingLevel}
            />
            <DocsEndpointCall lede={view.lede} />
          </div>
          <DocsPageActions
            markdown={docsPageMarkdown(detail, unit, { canMaintain })}
            markdownHref={docsMarkdownHref(projectId, pageKey)}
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
        {detail.sdk?.kind === 'sdk-method' ? (
          <DocsSdkMethod contract={detail.sdk} base={base} />
        ) : detail.sdk?.kind === 'type' ? (
          <DocsSdkType contract={detail.sdk} base={base} />
        ) : null}
      </header>
      <div className="mt-6 flex flex-col gap-10">
        {view.blocks.map((block) => {
          const id = `${idPrefix}${block.id}`
          return (
            <DocsBlockSection
              key={block.id}
              id={id}
              title={block.title}
              spy={spy}
            >
              <div data-column="centre">
                <DocsSectionHeading id={id} title={block.title} />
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
                      ...(detail.sdk
                        ? SDK_CONTRACT_FIELDS[detail.sdk.kind]
                        : []),
                      ...(hasFieldExamples ? EXAMPLE_FIELDS : []),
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
                  <DocsProse
                    section={block.prose}
                    projectId={projectId}
                    pageKey={pageKey}
                    idPrefix={idPrefix}
                    canMaintain={canMaintain}
                    references={references}
                    hasAsidePanel={hasAsidePanel}
                    pageLayer={pageLayer}
                  />
                ) : null}
              </div>
              {hasFieldExamples && block.id === codeBlockId ? (
                <div className="mt-4 xl:hidden" data-column="right">
                  <DocsCodePanel examples={view.examples} />
                </div>
              ) : null}
            </DocsBlockSection>
          )
        })}
        {kind === 'endpoint'
          ? (() => {
              const allBlocks = [...view.blocks, ...view.built]
              const raises = detail.contract?.raises ?? []
              const showRaises =
                raises.length > 0 && !hasStoredErrors(allBlocks)
              return [
                ...(showRaises
                  ? [
                      <DocsBlockSection
                        key="contract-errors"
                        id={`${idPrefix}errors`}
                        title="Errors"
                        spy={spy}
                      >
                        <DocsSectionHeading
                          id={`${idPrefix}errors`}
                          title="Errors"
                        />
                        <DocsEndpointErrors raises={raises} base={base} />
                      </DocsBlockSection>,
                    ]
                  : []),
                ...endpointGaps(allBlocks, detail.contract).map((title) => {
                  const id = `${idPrefix}gap-${title.toLowerCase()}`
                  return (
                    <DocsBlockSection key={id} id={id} title={title} spy={spy}>
                      <DocsSectionHeading id={id} title={title} />
                      <DocsEndpointGap />
                    </DocsBlockSection>
                  )
                }),
              ]
            })()
          : null}
        {hasFieldExamples && !codeBlockId ? (
          <div className="mt-4 xl:hidden" data-column="right">
            <DocsCodePanel examples={view.examples} />
          </div>
        ) : null}
        {view.extras.map((section) => {
          const id = `${idPrefix}${section.key}`
          return (
            <DocsBlockSection
              key={section.id}
              id={id}
              title={section.title}
              spy={spy}
            >
              <DocsSectionHeading id={id} title={section.title} />
              <DocsProse
                section={section}
                projectId={projectId}
                pageKey={pageKey}
                idPrefix={idPrefix}
                canMaintain={canMaintain}
                references={references}
                hasAsidePanel={hasAsidePanel}
                pageLayer={pageLayer}
              />
            </DocsBlockSection>
          )
        })}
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
        pageKey={pageKey}
        idPrefix={idPrefix}
        canMaintain={canMaintain}
        references={references}
        pageLayer={pageLayer}
      />
      <footer className="text-fg-muted border-line text-small mt-10 border-t pt-4">
        <p>Updated {formatDate(updatedAt)}</p>
      </footer>
    </article>
  )
}
