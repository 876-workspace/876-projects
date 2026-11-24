import {
  docsChangesSchema,
  type DocsChangeEntry,
} from '@876/projects/contracts'
import { extractSections, findTemplate } from '@876/projects/guidance'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { listBehaviourChangesForIssues } from '../behaviour/index.js'
import {
  canReadProject,
  findEntityById,
  findEntityByKey,
  type KnowledgeActor,
} from '../software/index.js'
import { shippedStateForIssues } from '../releases/index.js'
import * as repository from './docs.changes.repository.js'

export const CHANGES_MAX_LIMIT = 10
const OUTCOME_MAX = 600
const HOW_IT_WORKS_MAX = 4000
const MAX_PAGES_PER_RUN = 50
const MAX_DECISIONS_PER_RUN = 50
const MAX_BEHAVIOUR_CHANGES_PER_RUN = 20

function parseCursor(value: string | undefined): repository.RunCursor | null {
  if (!value) return null
  const [completedAt, ...rest] = value.split(':')
  const id = rest.join(':')
  if (!completedAt || !id || !/^\d+$/.test(completedAt)) return null
  return { completedAt: BigInt(completedAt), id }
}

function formatCursor(run: { completedAt: bigint | null; id: string }) {
  return `${run.completedAt}:${run.id}`
}

function descendantIds(
  entities: readonly { id: string; parentEntityId: string | null }[],
  rootId: string
) {
  const children = new Map<string, string[]>()
  for (const entity of entities) {
    if (!entity.parentEntityId) continue
    const list = children.get(entity.parentEntityId) ?? []
    list.push(entity.id)
    children.set(entity.parentEntityId, list)
  }
  const seen = new Set<string>()
  const queue = [rootId]
  while (queue.length) {
    const id = queue.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    queue.push(...(children.get(id) ?? []))
  }
  return seen
}

function sectionText(
  key: 'outcome' | 'walkthrough',
  reports: readonly { bodyMarkdown: string }[]
) {
  const section = findTemplate('report-implementation')!.sections.find(
    (item) => item.key === key
  )!
  for (const report of reports) {
    const text = extractSections(report.bodyMarkdown, [
      section.heading,
      ...section.synonyms,
    ]).find((item) => item.text)?.text
    if (text) return text
  }
  return null
}

/** The Run's own (orchestrator) report first, then the latest worker report. */
function orderReports<
  T extends { execution: { role: string }; finalizedAt: bigint | null },
>(reports: readonly T[]) {
  return [...reports].sort(
    (a, b) =>
      Number(b.execution.role === 'orchestrator') -
        Number(a.execution.role === 'orchestrator') ||
      Number(b.finalizedAt ?? 0n) - Number(a.finalizedAt ?? 0n)
  )
}

export async function changes(
  organizationId: string,
  projectRef: string,
  query: { entity?: string; limit?: number; startingAfter?: string },
  actor?: KnowledgeActor
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (
    actor &&
    actor.kind !== 'service' &&
    (project.visibility === 'private' || actor.delegatedProjectId)
  ) {
    if (
      !(await canReadProject(
        {
          id: project.id,
          tenantId: project.tenantId ?? tenant.id,
          visibility: project.visibility ?? 'organization',
        },
        actor
      ))
    )
      return { data: null, error: getError('projects/project-not-found') }
  }
  let scope: Set<string> | null = null
  if (query.entity) {
    const entity =
      (await findEntityById(tenant.id, project.id, query.entity)) ??
      (await findEntityByKey(tenant.id, project.id, query.entity))
    if (!entity)
      return {
        data: null,
        error: getError('projects/software-entity-not-found'),
      }
    scope = descendantIds(
      await repository.listProjectEntityTree(tenant.id, project.id),
      entity.id
    )
  }
  const limit = Math.max(
    1,
    Math.min(query.limit ?? CHANGES_MAX_LIMIT, CHANGES_MAX_LIMIT)
  )
  let cursor = parseCursor(query.startingAfter)
  const matched: Awaited<ReturnType<typeof repository.listCompletedRuns>> = []
  let exhausted = false
  let lastScanned: (typeof matched)[number] | null = null
  for (
    let batch = 0;
    batch < repository.CHANGES_MAX_BATCHES && matched.length <= limit;
    batch += 1
  ) {
    const runs = await repository.listCompletedRuns(
      tenant.id,
      project.id,
      cursor,
      repository.CHANGES_SCAN_BATCH
    )
    const owned = scope
      ? await repository.ownedEntitiesByRun(
          tenant.id,
          project.id,
          runs.map((run) => run.id)
        )
      : null
    for (const run of runs) {
      if (matched.length > limit) break
      lastScanned = run
      const entities = owned?.get(run.id)
      if (scope && ![...(entities ?? [])].some((id) => scope.has(id))) continue
      matched.push(run)
    }
    if (runs.length < repository.CHANGES_SCAN_BATCH) {
      exhausted = true
      break
    }
    cursor = { completedAt: runs.at(-1)!.completedAt!, id: runs.at(-1)!.id }
  }
  const page = matched.slice(0, limit)
  const hasMore = matched.length > limit || !exhausted
  const nextCursor = !hasMore
    ? null
    : matched.length > limit
      ? formatCursor(page.at(-1)!)
      : lastScanned
        ? formatCursor(lastScanned)
        : null
  const runIds = page.map((run) => run.id)
  const issueIds = page.map((run) => run.issueId).filter(Boolean)
  const [reports, revisions, decisions, behaviourChanges] = await Promise.all([
    repository.listFinalReports(tenant.id, runIds),
    repository.listRunPages(tenant.id, project.id, runIds),
    repository.listRunDecisions(tenant.id, runIds),
    listBehaviourChangesForIssues(tenant.id, project.id, issueIds),
  ])
  const changesByIssue = new Map<string, typeof behaviourChanges>()
  for (const change of behaviourChanges) {
    if (!change.issueId) continue
    if (scope && change.entityId && !scope.has(change.entityId)) continue
    const list = changesByIssue.get(change.issueId) ?? []
    if (list.length < MAX_BEHAVIOUR_CHANGES_PER_RUN) list.push(change)
    changesByIssue.set(change.issueId, list)
  }
  const shipped = await shippedStateForIssues(tenant.id, issueIds)
  const entries: DocsChangeEntry[] = page.map((run) => {
    const runReports = orderReports(
      reports.filter((report) => report.execution.runId === run.id)
    )
    const outcome = sectionText('outcome', runReports)
    const howItWorks = sectionText('walkthrough', runReports)
    const startedAt = run.startedAt ?? run.createdAt
    const pages = new Map<string, DocsChangeEntry['pages'][number]>()
    for (const revision of revisions) {
      if (revision.runId !== run.id) continue
      const unitKey = revision.page.unitKey ?? revision.page.key
      if (pages.has(unitKey) || pages.size >= MAX_PAGES_PER_RUN) continue
      pages.set(unitKey, {
        unitKey,
        title: revision.page.title,
        change: revision.page.createdAt >= startedAt ? 'created' : 'updated',
      })
    }
    return {
      runId: run.id,
      runTitle: run.title,
      issueIdentifier: run.issue.identifier,
      shipped: shipped.get(run.issueId),
      completedAt: Number(run.completedAt),
      outcome: outcome === null ? null : outcome.slice(0, OUTCOME_MAX),
      howItWorks:
        howItWorks === null ? null : howItWorks.slice(0, HOW_IT_WORKS_MAX),
      pages: [...pages.values()],
      decisions: decisions
        .filter((decision) => decision.runId === run.id)
        .slice(0, MAX_DECISIONS_PER_RUN)
        .map((decision) => ({
          id: decision.id,
          displayId: decision.displayId,
          title: decision.title,
        })),
      behaviourChanges: changesByIssue.get(run.issueId) ?? [],
    }
  })
  return {
    data: docsChangesSchema.parse({
      object: 'projects.docs-changes',
      entries,
      hasMore,
      nextCursor,
    }),
    error: null,
  }
}
