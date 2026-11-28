import {
  docsWhySchema,
  type DocsWhy,
  type Decision,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { extractSections, findTemplate } from '@876/projects/guidance'
import {
  canReadProject,
  findEntityById,
  findEntityByKey,
  listEntityRunIds,
  listEntityStatements,
  type KnowledgeActor,
} from '../software/index.js'
import {
  listDecisionsForTarget,
  listDecisionReferences,
  retrieveDecision,
} from '../delivery/index.js'
import { listEntityDocs } from './docs.reads.js'
import { shippedStateForIssues } from '../releases/index.js'
import * as repository from './docs.why.repository.js'

const MAX_DECISIONS = 20
const MAX_RUNS = 10
const MAX_STATEMENTS = 50

function hasWalkthrough(bodyMarkdown: string) {
  const section = findTemplate('report-implementation')!.sections.find(
    (item) => item.key === 'walkthrough'
  )!
  return extractSections(bodyMarkdown, [
    section.heading,
    ...section.synonyms,
  ]).some((item) => item.text)
}

export async function why(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  access: { canReadPlans: boolean; actor?: KnowledgeActor }
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (
    access.actor &&
    access.actor.kind !== 'service' &&
    (project.visibility === 'private' || access.actor.delegatedProjectId)
  ) {
    if (
      !(await canReadProject(
        {
          id: project.id,
          tenantId: project.tenantId ?? tenant.id,
          visibility: project.visibility ?? 'organization',
        },
        access.actor
      ))
    )
      return { data: null, error: getError('projects/project-not-found') }
  }
  const entity =
    (await findEntityById(tenant.id, project.id, entityRef)) ??
    (await findEntityByKey(tenant.id, project.id, entityRef))
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const [pages, statements] = await Promise.all([
    listEntityDocs(tenant.id, project.id, entity.id, entity.docPageId),
    listEntityStatements(tenant.id, project.id, [entity.id], MAX_STATEMENTS),
  ])
  const matches = await Promise.all([
    listDecisionsForTarget(organizationId, {
      targetType: 'software-entity',
      targetId: entity.id,
      relation: 'governs',
    }),
    ...pages.map((page) =>
      listDecisionsForTarget(organizationId, {
        targetType: 'doc',
        targetId: page.id,
        relation: 'governs',
      })
    ),
  ])
  for (const match of matches)
    if (match.error) return { data: null, error: match.error }
  const decisions = new Map<
    string,
    Pick<
      Decision,
      'id' | 'displayId' | 'title' | 'status' | 'supersededById' | 'createdAt'
    >
  >()
  for (const match of matches)
    for (const item of match.data ?? [])
      decisions.set(item.decision.id, item.decision)
  for (const statement of statements) {
    if (!statement.decisionId || decisions.has(statement.decisionId)) continue
    const linked = await retrieveDecision(organizationId, statement.decisionId)
    if (
      linked.data &&
      (linked.data.projectId === project.id || linked.data.projectId === null)
    )
      decisions.set(linked.data.id, {
        id: linked.data.id,
        displayId: linked.data.displayId,
        title: linked.data.title,
        status: linked.data.status as Decision['status'],
        supersededById: linked.data.supersededById,
        createdAt: linked.data.createdAt,
      })
  }
  const ordered = [...decisions.values()]
    .sort(
      (a, b) =>
        Number(a.status === 'superseded') - Number(b.status === 'superseded') ||
        b.createdAt - a.createdAt ||
        b.id.localeCompare(a.id)
    )
    .slice(0, MAX_DECISIONS)
  const resolved: DocsWhy['decisions'] = []
  for (const decision of ordered) {
    const references = await listDecisionReferences(
      organizationId,
      decision.id,
      { canReadPlans: access.canReadPlans }
    )
    if (references.error) return { data: null, error: references.error }
    const successor = decision.supersededById
      ? await retrieveDecision(organizationId, decision.supersededById)
      : null
    if (successor?.error) return { data: null, error: successor.error }
    resolved.push({
      id: decision.id,
      displayId: decision.displayId,
      title: decision.title,
      status: decision.status,
      supersededBy: successor?.data
        ? { id: successor.data.id, displayId: successor.data.displayId }
        : null,
      background: references.data.references
        .filter(
          (ref) =>
            ref.targetType === 'plan-document' && ref.relation === 'supports'
        )
        .map((ref) => ({
          documentId: ref.targetId,
          label: ref.label ?? ref.targetId,
          planId: ref.planId ?? null,
        })),
    })
  }
  const runIds = await listEntityRunIds(tenant.id, entity.id)
  const runs = await repository.listChangingRuns(
    tenant.id,
    project.id,
    runIds,
    MAX_RUNS
  )
  const reports = await repository.listImplementationReports(
    tenant.id,
    runs.map((run) => run.id)
  )
  const walkthroughRuns = new Set(
    reports
      .filter((report) => hasWalkthrough(report.bodyMarkdown))
      .map((report) => report.execution.runId)
  )
  const shipped = await shippedStateForIssues(
    tenant.id,
    runs.map((run) => run.issueId)
  )
  return {
    data: docsWhySchema.parse({
      object: 'projects.docs-why',
      decisions: resolved,
      statements,
      changedBy: runs.map((run) => ({
        runId: run.id,
        title: run.title,
        completedAt: run.completedAt === null ? null : Number(run.completedAt),
        issueIdentifier: run.issue.identifier,
        shipped: shipped.get(run.issueId),
        hasWalkthrough: walkthroughRuns.has(run.id),
      })),
    }),
    error: null,
  }
}
