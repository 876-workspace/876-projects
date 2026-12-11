import type { DocsCatalog } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'

import { catalogHasPages, projectDocsBase } from '../docs-catalog.js'
import { loadDocsCatalog } from '../docs-unit-data.js'
import {
  DocsProjectBlock,
  type DocsEmptyProjectMaintainerDetail,
} from './docs-project-block.js'
import { DocsSearchForm } from './docs-shell.js'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

/** Page size when loading readable Projects for the hub. */
export const DOCS_HUB_PROJECT_LIMIT = 25
const MAX_HUB_PROJECT_PAGES = 10

function summarizeEmptyProjectGaps(input: {
  awaitingApproval: number
  missing: number
  stub: number
  stale: number
  incomplete: number
  unbound: number
}): string {
  const parts: string[] = []
  if (input.awaitingApproval > 0)
    parts.push(`${input.awaitingApproval} awaiting approval`)
  if (input.missing > 0)
    parts.push(
      `${input.missing} missing ${input.missing === 1 ? 'page' : 'pages'}`
    )
  if (input.stub > 0)
    parts.push(`${input.stub} ${input.stub === 1 ? 'stub' : 'stubs'}`)
  if (input.stale > 0) parts.push(`${input.stale} stale`)
  if (input.incomplete > 0) parts.push(`${input.incomplete} incomplete`)
  if (input.unbound > 0)
    parts.push(
      `${input.unbound} unbound ${input.unbound === 1 ? 'entity' : 'entities'}`
    )
  if (parts.length > 0) return `Missing: ${parts.join(', ')}.`
  return 'No software entities mapped yet. Run docs.init or create a page.'
}

async function loadEmptyProjectMaintainerDetail(
  orgId: string,
  projectId: string,
  base: string
): Promise<DocsEmptyProjectMaintainerDetail> {
  const gapsCall =
    typeof projects.docs?.gaps === 'function'
      ? projects.docs.gaps(orgId, projectId, { limit: 1 }).catch(() => null)
      : Promise.resolve(null)
  const readinessCall =
    typeof projects.projects?.docsReadiness === 'function'
      ? projects.projects.docsReadiness(orgId, projectId).catch(() => null)
      : Promise.resolve(null)
  const [gapsResult, readinessResult] = await Promise.all([
    gapsCall,
    readinessCall,
  ])
  const gapsData = gapsResult && !gapsResult.error ? gapsResult.data : null
  const readinessData =
    readinessResult && !readinessResult.error ? readinessResult.data : null
  const summary =
    gapsData || readinessData
      ? summarizeEmptyProjectGaps({
          awaitingApproval: readinessData?.counts?.['awaiting-approval'] ?? 0,
          missing: gapsData?.totals.missing ?? 0,
          stub: gapsData?.totals.stub ?? 0,
          stale: gapsData?.totals.stale ?? 0,
          incomplete: gapsData?.totals.incomplete ?? 0,
          unbound: gapsData?.unbound.length ?? 0,
        })
      : 'No documentation published yet. Open Maintain or create a page.'
  return {
    summary,
    maintainHref: `${base}/maintain`,
    createHref: `${base}/new`,
  }
}

async function listReadableHubProjects(orgId: string) {
  const first = await projects.projects.list(orgId, {
    limit: DOCS_HUB_PROJECT_LIMIT,
  })
  if (first.error || !first.data)
    return { data: null, error: first.error, incomplete: false }
  const all = [...first.data.data]
  let hasMore = Boolean(first.data.has_more)
  let pages = 1
  while (hasMore && pages < MAX_HUB_PROJECT_PAGES && all.length > 0) {
    const cursor = all[all.length - 1]!.id
    const next = await projects.projects.list(orgId, {
      limit: DOCS_HUB_PROJECT_LIMIT,
      startingAfter: cursor,
    })
    if (next.error || !next.data || next.data.data.length === 0) break
    all.push(...next.data.data)
    hasMore = Boolean(next.data.has_more)
    pages++
  }
  return { data: all, error: null, incomplete: hasMore }
}

/**
 * The Docs hub body: one block per readable Project. Projects with no pages
 * yet show their name, "No pages yet", and — for maintainers only — what is
 * missing. Search is per Project, so the box shows only when the reader has
 * exactly one.
 */
export async function DocsHubData({
  orgId,
  canMaintain = false,
}: {
  orgId: string
  canMaintain?: boolean
}) {
  const list = await listReadableHubProjects(orgId)
  if (list.error || !list.data)
    return (
      <Callout tone="negative" role="alert" label="Docs are unavailable">
        {list.error?.message ?? 'Please try again.'}
      </Callout>
    )
  const readable = list.data
  const catalogs = await Promise.all(
    readable.map((project) => loadDocsCatalog(orgId, project.id))
  )
  const loaded: DocsCatalog[] = catalogs.flatMap((result) =>
    !result.error && result.data ? [result.data] : []
  )
  const withPages = loaded.filter((catalog) => catalogHasPages(catalog))
  const withoutPages = loaded.filter((catalog) => !catalogHasPages(catalog))
  const blocks = [...withPages, ...withoutPages]
  const maintainerDetails = new Map<string, DocsEmptyProjectMaintainerDetail>()
  if (canMaintain && withoutPages.length > 0) {
    const details = await Promise.all(
      withoutPages.map(
        async (catalog) =>
          [
            catalog.project.id,
            await loadEmptyProjectMaintainerDetail(
              orgId,
              catalog.project.id,
              projectDocsBase(catalog.project.id)
            ),
          ] as const
      )
    )
    for (const [projectId, detail] of details) {
      maintainerDetails.set(projectId, detail)
    }
  }
  const only = !list.incomplete && readable.length === 1 ? readable[0] : undefined
  return (
    <>
      {list.incomplete ? (
        <Callout tone="negative" role="alert" label="Not all projects could be loaded">
          The projects already loaded are shown below. Reload to try again.
        </Callout>
      ) : null}
      {only ? (
        <DocsSearchForm base={projectDocsBase(only.id)} query="" />
      ) : null}
      {blocks.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nothing here yet.</EmptyTitle>
            <EmptyDescription>
              Docs build up as work is done on your projects.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-10">
          {blocks.map((catalog) => (
            <DocsProjectBlock
              key={catalog.project.id}
              catalog={catalog}
              base={projectDocsBase(catalog.project.id)}
              headingHref={projectDocsBase(catalog.project.id)}
              emptyMaintainerDetail={
                canMaintain
                  ? (maintainerDetails.get(catalog.project.id) ?? null)
                  : null
              }
            />
          ))}
        </div>
      )}
    </>
  )
}
