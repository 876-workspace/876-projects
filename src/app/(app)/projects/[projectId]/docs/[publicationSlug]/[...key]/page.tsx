import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import type { DocsPageDetail } from '@876/projects/contracts'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { DocsShell } from '@/features/docs/components/docs-shell'
import { DocsLayerProvider } from '@/features/docs/components/docs-layer-context'
import { DocsReaderHeader } from '@/features/docs/components/docs-reader-header'
import { DocsMobileSections } from '@/features/docs/components/docs-mobile'
import { DocsAboutPage } from '@/features/docs/components/docs-about-page'
import { DocsSources } from '@/features/docs/components/docs-sources'
import { DocsWhyData } from '@/features/docs/components/docs-why-data'
import { DocsSetMenuNav } from '@/features/docs/components/docs-set-menu'
import { DocsPublicationView } from '@/features/docs/components/docs-publication-view'
import { DocsContinuousReader } from '@/features/docs/components/docs-continuous-reader'
import { DocsScrollProvider } from '@/features/docs/components/docs-scroll-context'
import {
  DocsDetail,
  DocsEntityRelations,
  DocsPageAside,
  DocsPrevNext,
  DocsToc,
  docsPagePanelExamples,
} from '@/features/docs/components/docs-data'
import { hasGeneratedCodeExamples } from '@/features/docs/components/docs-reference'
import { decodeSegment, projectDocsBase } from '@/features/docs/docs-catalog'
import { docsPageLocation } from '@/features/docs/docs-page-location'
import {
  NO_PUBLICATION,
  findPublication,
  publicationBase,
  publicationPageHref,
  publicationTabs,
} from '@/features/docs/docs-publications'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import {
  buildContinuousManifest,
  continuousPageSectionId,
  initialContinuousWindow,
} from '@/features/docs/docs-continuous'
import {
  loadDocsCatalog,
  loadDocsPublication,
  loadDocsPublications,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import {
  docsStoredFields,
  isDocsPageHidden,
} from '@/features/docs/docs-page-view'
import { docsTieredTocEntries } from '@/features/docs/docs-tiers'
import {
  docsFeatureKeys,
  loadDocsFeatureReferences,
} from '@/features/docs/docs-feature-data'
import { DocsFeatureLinksData } from '@/features/docs/components/docs-feature-links'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import { DocsPageProvenanceData } from '@/features/projects/docs/project-docs-readiness-data'
import { GlossaryContextProvider } from '@/features/glossary/glossary-context'
import { loadAllGlossaryTerms } from '@/features/glossary/load-glossary-terms'
import { DocsPageReadTracker } from '@/features/docs/components/docs-page-read-tracker'
import { Callout } from '@/design-system/data/callout'
import { Page } from '@/design-system/layout/page'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

type Params = Promise<{
  projectId: string
  publicationSlug: string
  key: string[]
}>

export async function generateMetadata({ params }: { params: Params }) {
  const { projectId, key } = await params
  const { orgId } = await requireProjectsContext()
  const result = await projects.docs.pageByKey(
    orgId,
    projectId,
    key.map(decodeURIComponent).join('/')
  )
  if (result.error) return { title: 'Docs' }
  return { title: `${result.data.page.title} · Docs` }
}

export default async function DocsPageDetailPage({
  params,
  searchParams,
}: {
  params: Params
  searchParams?: Promise<{ view?: string | string[] }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, publicationSlug, key } = await params
  const view = searchParams ? (await searchParams).view : undefined
  const initialMode = parseDocsLayerModeParam(view) ?? undefined
  const base = projectDocsBase(projectId)
  const segment = decodeSegment(publicationSlug)
  const pageKey = key.map(decodeURIComponent).join('/')
  const publications = await loadDocsPublications(orgId, projectId)
  const publicationList = publications.data?.data ?? []
  const publication = findPublication(publicationList, segment)
  // A link from before publications (D02): the segment starts the page key.
  if (!publication && segment !== NO_PUBLICATION) {
    const location = await docsPageLocation(
      orgId,
      projectId,
      `${segment}/${pageKey}`
    )
    if (location) redirect(location)
  }
  // Page links stay inside the publication being read.
  const pageBase = publicationBase(base, publication?.slug ?? NO_PUBLICATION)
  const result = await projects.docs.pageByKey(orgId, projectId, pageKey)
  if (
    result.error?.code === 'projects/docs-page-not-found' &&
    publication?.kind === 'error-reference'
  ) {
    // An error code's page (D05) is built from the error reference itself.
    const [reference, catalog] = await Promise.all([
      loadDocsPublication(orgId, projectId, publication.id),
      loadDocsCatalog(orgId, projectId),
    ])
    if (reference.data?.errors?.some((entry) => entry.code === pageKey))
      return (
        <Page>
          <DocsLayerProvider initialMode={initialMode}>
            <DocsPublicationView
              publication={reference.data}
              publications={publicationTabs(base, publicationList)}
              base={base}
              projectName={catalog.data?.project.name ?? 'Project'}
              canMaintain={canAccess(access, 'docs.maintain')}
              errorCode={pageKey}
            />
          </DocsLayerProvider>
        </Page>
      )
  }
  if (result.error?.code === 'projects/docs-page-not-found') {
    // A page key that starts with a publication's slug or kind.
    const location = publication
      ? await docsPageLocation(orgId, projectId, `${segment}/${pageKey}`)
      : null
    if (location) redirect(location)
    notFound()
  }
  if (result.error)
    return (
      <Page>
        <Callout tone="negative" role="alert" label="Docs page unavailable">
          {result.error.message}
        </Callout>
      </Page>
    )
  const detail = result.data
  // The page moved to another publication: open it there.
  const placedKind = detail.placement?.set.key
  if (publication && placedKind && placedKind !== publication.kind) {
    const location = await docsPageLocation(orgId, projectId, pageKey)
    if (
      location &&
      location !== publicationPageHref(base, publication.slug, pageKey)
    )
      redirect(location)
  }
  const unit = unitMetaFromPage(detail.page)
  const archived = detail.page.lifecycle === 'archived'
  const hidden = !archived && isDocsPageHidden(detail, unit)
  const examples = hidden || archived ? [] : docsPagePanelExamples(detail, unit)
  const hasGeneratedPanel =
    !hidden && !archived && hasGeneratedCodeExamples(detail)
  const { fields, kind } = docsStoredFields(detail, unit)
  const featureReferences =
    !hidden && !archived && kind === 'feature'
      ? loadDocsFeatureReferences(orgId, projectId, detail)
      : null
  const placement = detail.placement
  const [catalog, menu, glossaryTerms] = await Promise.all([
    placement ? loadDocsCatalog(orgId, projectId) : Promise.resolve(null),
    placement
      ? loadDocsSetMenu(
          orgId,
          projectId,
          placement.set.key,
          placement.product?.key ?? null
        )
      : Promise.resolve(null),
    loadAllGlossaryTerms(orgId, { project: projectId }),
  ])
  const catalogData = catalog?.data ?? null
  const menuData = menu?.data ?? null
  const canMaintain = canAccess(access, 'docs.maintain')
  const isReference = placement?.set.reference ?? false

  const manifest =
    isReference && menuData && !archived && !hidden
      ? buildContinuousManifest(menuData, pageBase)
      : []
  const initialWindow =
    manifest.length > 0
      ? initialContinuousWindow(manifest, {
          pageId: detail.page.id,
          pageKey: detail.page.key,
        })
      : { targetIndex: -1, endIndex: 0, windowItems: [] }
  const continuous = initialWindow.targetIndex !== -1

  const initialPages: DocsPageDetail[] = [detail]
  if (continuous && initialWindow.windowItems.length > 1) {
    const neighborResults = await Promise.all(
      initialWindow.windowItems
        .slice(1)
        .map((item) => projects.docs.pageByKey(orgId, projectId, item.pageKey))
    )
    const seenIds = new Set<string>([detail.page.id])
    for (let index = 0; index < neighborResults.length; index += 1) {
      const neighborItem = initialWindow.windowItems[index + 1]!
      const neighborResult = neighborResults[index]!
      if (neighborResult.error || !neighborResult.data) continue
      const neighborDetail = neighborResult.data
      if (
        seenIds.has(neighborDetail.page.id) ||
        neighborDetail.page.key !== neighborItem.pageKey
      )
        continue
      const neighborUnit = unitMetaFromPage(neighborDetail.page)
      if (
        neighborDetail.page.lifecycle === 'archived' ||
        isDocsPageHidden(neighborDetail, neighborUnit)
      )
        continue
      seenIds.add(neighborDetail.page.id)
      initialPages.push(neighborDetail)
    }
  }

  const tocEntries =
    hidden || archived || continuous ? [] : docsTieredTocEntries(detail, unit)
  const initialActiveId = continuous
    ? continuousPageSectionId(detail.page.key)
    : (tocEntries[0]?.id ?? null)
  const linkedFields = featureReferences
    ? Object.fromEntries(
        (['businessRules', 'dependsOn'] as const).map((name) => [
          name,
          <Suspense key={name} fallback={null}>
            <DocsFeatureLinksData
              name={name}
              keys={docsFeatureKeys(fields[name])}
              base={pageBase}
              references={featureReferences}
            />
          </Suspense>,
        ])
      )
    : undefined
  const showAside =
    !hidden &&
    !archived &&
    (continuous || examples.length > 0 || hasGeneratedPanel)

  return (
    <Page>
      {!archived && !hidden ? (
        <DocsPageReadTracker projectId={projectId} pageId={detail.page.id} />
      ) : null}
      <GlossaryContextProvider
        value={{
          projectId,
          glossaryHref: `/projects/${encodeURIComponent(projectId)}/glossary`,
          terms: glossaryTerms,
        }}
      >
        <DocsLayerProvider initialMode={initialMode}>
          <DocsReaderHeader
            base={base}
            projectName={catalogData?.project.name ?? 'Project'}
            product={null}
            current={
              publication
                ? {
                    key: publication.slug,
                    label: publication.title,
                    layerKey: publication.kind,
                  }
                : (placement?.set ?? null)
            }
            sets={publicationTabs(base, publicationList)}
            canMaintain={canMaintain}
          />
          <DocsScrollProvider
            continuous={continuous}
            initialActiveId={initialActiveId}
          >
            <DocsShell
              reference={isReference}
              nav={
                menuData ? (
                  <DocsSetMenuNav
                    menu={menuData}
                    base={pageBase}
                    activePageId={detail.page.id}
                  />
                ) : (
                  <span />
                )
              }
              toc={
                hidden || archived || continuous ? undefined : (
                  <DocsToc detail={detail} unit={unit} />
                )
              }
              aside={
                showAside ? <DocsPageAside examples={examples} /> : undefined
              }
            >
              {hidden ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No documentation yet</EmptyTitle>
                    <EmptyDescription>
                      Docs build up as work is done on this project.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    {
                      <Link
                        href={base}
                        className="underline underline-offset-4"
                      >
                        Docs
                      </Link>
                    }
                  </EmptyContent>
                </Empty>
              ) : continuous ? (
                <DocsContinuousReader
                  projectId={projectId}
                  base={pageBase}
                  manifest={manifest}
                  initialPages={initialPages}
                  initialStartIndex={initialWindow.targetIndex}
                  initialEndIndex={initialWindow.endIndex}
                  targetKey={detail.page.key}
                  canMaintain={canMaintain}
                  linkedFields={linkedFields}
                />
              ) : (
                <>
                  <DocsMobileSections detail={detail} unit={unit} />
                  <DocsDetail
                    detail={detail}
                    unit={unit}
                    canMaintain={canMaintain}
                    linkedFields={linkedFields}
                  />
                </>
              )}
              {continuous ? (
                archived || hidden ? null : (
                  <footer aria-label={`About ${detail.page.title}`}>
                    <DocsAboutPage
                      detail={detail}
                      base={base}
                      label={`About ${detail.page.title}`}
                    >
                      {detail.page.entityId ? (
                        <Suspense fallback={null}>
                          <DocsEntityRelations
                            orgId={orgId}
                            projectId={projectId}
                            entityId={detail.page.entityId}
                            canMaintain={canMaintain}
                          />
                        </Suspense>
                      ) : null}
                      {canMaintain ? (
                        <Suspense fallback={null}>
                          <DocsSources orgId={orgId} projectId={projectId} />
                        </Suspense>
                      ) : null}
                      <Suspense fallback={null}>
                        <DocsWhyData
                          orgId={orgId}
                          projectId={projectId}
                          entityId={detail.page.entityId}
                          pageId={detail.page.id}
                        />
                      </Suspense>
                      <Suspense fallback={null}>
                        <DocsPageProvenanceData
                          orgId={orgId}
                          projectId={projectId}
                          pageId={detail.page.id}
                        />
                      </Suspense>
                    </DocsAboutPage>
                  </footer>
                )
              ) : (
                <>
                  {detail.page.entityId && !archived && !hidden ? (
                    <Suspense fallback={null}>
                      <DocsEntityRelations
                        orgId={orgId}
                        projectId={projectId}
                        entityId={detail.page.entityId}
                        canMaintain={canMaintain}
                      />
                    </Suspense>
                  ) : null}
                  {archived || hidden ? null : (
                    <DocsAboutPage detail={detail} base={base}>
                      {canMaintain ? (
                        <Suspense fallback={null}>
                          <DocsSources orgId={orgId} projectId={projectId} />
                        </Suspense>
                      ) : null}
                      <Suspense fallback={null}>
                        <DocsWhyData
                          orgId={orgId}
                          projectId={projectId}
                          entityId={detail.page.entityId}
                          pageId={detail.page.id}
                        />
                      </Suspense>
                      <Suspense fallback={null}>
                        <DocsPageProvenanceData
                          orgId={orgId}
                          projectId={projectId}
                          pageId={detail.page.id}
                        />
                      </Suspense>
                    </DocsAboutPage>
                  )}
                  {menuData && !hidden ? (
                    <DocsPrevNext
                      menu={menuData}
                      base={pageBase}
                      currentId={detail.page.id}
                    />
                  ) : null}
                </>
              )}
            </DocsShell>
          </DocsScrollProvider>
        </DocsLayerProvider>
      </GlossaryContextProvider>
    </Page>
  )
}
