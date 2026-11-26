import { getError } from '../../http/errors.js'
import {
  comparePlannedAndRecordedChanges,
  listBehaviourChangesForIssues,
  parseBehaviourChangeSection,
} from '../behaviour/index.js'
import * as plans from '../plans/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import { canReadProject, type KnowledgeActor } from './knowledge.actor.js'
import { listEntityStatements } from './knowledge.statements.js'
import * as repository from './software.repository.js'

const truncate = (text: string | null | undefined, max: number) =>
  text ? text.slice(0, max) : ''

export async function getChangeTour(
  organizationId: string,
  projectRef: string,
  issueRef: string,
  runId?: string,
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
  const issue = await repository.findTourIssue(tenant.id, project.id, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const runs = await repository.listTourRuns(tenant.id, project.id, issue.id)
  const run = runId
    ? runs.find((item) => item.id === runId)
    : (runs.find((item) => item.status === 'completed') ??
      runs.find((item) => item.status !== 'canceled'))
  if (!run)
    return {
      data: null,
      error: getError('projects/run-not-found'),
    }
  const [
    plan,
    reports,
    decisions,
    checks,
    entityLinks,
    changes,
    developmentLinks,
    behaviourChanges,
  ] = await Promise.all([
    run.planRevisionId && run.planId
      ? plans.findPlanRevisionBody(tenant.id, run.planId, run.planRevisionId)
      : Promise.resolve(null),
    repository.listTourFinalReports(tenant.id, run.id),
    repository.listTourDecisions(tenant.id, run.id),
    repository.listTourChecks(tenant.id, run.id),
    repository.listTourRunEntityLinks(tenant.id, run.id),
    repository.listTourRunChanges(tenant.id, run.id),
    repository.listTourDevelopmentLinks(tenant.id, issue.id, run.id),
    listBehaviourChangesForIssues(tenant.id, project.id, [issue.id], 20),
  ])
  const selectedReport =
    reports.find((report) => report.execution.role === 'orchestrator') ??
    reports[0]
  const visibleEntities = entityLinks
    .filter((link) => link.entity.projectId === project.id)
    .map((link) => link.entity)
  const statements =
    visibleEntities.length > 0
      ? await listEntityStatements(
          tenant.id,
          project.id,
          visibleEntities.map((entity) => entity.id),
          25
        )
      : []
  const separateDecisions = decisions
    .filter((item) => item.kind !== 'deviation')
    .slice(0, 8)
  const deviations = decisions
    .filter((item) => item.kind === 'deviation')
    .slice(0, 8)
  const goal = plan?.body.match(/^\*\*Goal:\*\*\s*(.+)$/m)?.[1] ?? ''
  const entityById = new Map(
    visibleEntities.map((entity) => [entity.id, entity])
  )
  const plannedChanges =
    typeof parseBehaviourChangeSection === 'function'
      ? (parseBehaviourChangeSection(plan?.body) ?? [])
      : []
  const unexpectedBehaviourChanges =
    plannedChanges.length > 0 &&
    typeof comparePlannedAndRecordedChanges === 'function'
      ? comparePlannedAndRecordedChanges(
          plannedChanges,
          behaviourChanges.map((change) => {
            const entity = change.entityId
              ? entityById.get(change.entityId)
              : null
            return {
              id: change.id,
              entityId: change.entityId,
              entityKey: entity?.key ?? null,
              entityName: entity?.name ?? null,
              category: change.category,
              summary: change.summary,
            }
          })
        ).unexpected
      : []
  const data = {
    object: 'projects.change-tour' as const,
    issue: { id: issue.id, identifier: issue.identifier, title: issue.title },
    run: {
      id: run.id,
      number: run.number,
      status: run.status,
      docsStatus: run.docsStatus,
    },
    otherRuns: runs
      .filter((item) => item.id !== run.id)
      .slice(0, 10)
      .map((item) => ({
        id: item.id,
        number: item.number,
        status: item.status,
      })),
    plan: plan
      ? {
          planId: plan.planId,
          planRevisionId: plan.id,
          goal: truncate(goal, 500),
        }
      : null,
    whatChanged:
      truncate(selectedReport?.summary || run.completionSummary, 1200) ||
      'No final report recorded.',
    why:
      truncate(
        [issue.summary || issue.title, goal].filter(Boolean).join(' '),
        800
      ) || 'No plan recorded.',
    howItWorksNow:
      truncate(
        visibleEntities
          .map(
            (entity) =>
              `${entity.name}: ${entity.summary ?? 'No explanation yet.'}`
          )
          .join('\n'),
        1500
      ) || 'No linked software explanation recorded.',
    codeAreas: [
      ...new Set(
        changes.flatMap((change) =>
          change.changedPaths.map((path) => path.path)
        )
      ),
    ]
      .slice(0, 8)
      .map((path) => truncate(path, 160)),
    decisions: separateDecisions.slice(0, 5).map((item) => ({
      id: item.id,
      title: truncate(item.title, 100),
      explanation: truncate(item.bodyMarkdown, 180),
    })),
    deviations: deviations.slice(0, 5).map((item) => ({
      id: item.id,
      title: truncate(item.title, 100),
      explanation: truncate(item.bodyMarkdown, 180),
    })),
    verification: checks.slice(0, 6).map((item) => ({
      name: truncate(item.name, 100),
      status: item.status,
      summary: truncate(item.summary, 150),
    })),
    followUp: [
      run.docsStatus === 'pending'
        ? 'Documentation reconciliation pending.'
        : '',
      ...reports.flatMap(
        (report) => report.bodyMarkdown.match(/^Follow-ups:\s*(.+)$/gm) ?? []
      ),
    ]
      .filter(Boolean)
      .slice(0, 5)
      .map((item) => truncate(item, 160)),
    links: developmentLinks
      .filter((link) => link.url.length <= 500)
      .slice(0, 4)
      .map((link) => ({
        kind: link.kind,
        url: link.url,
        label: link.label ? truncate(link.label, 100) : null,
      })),
    entities: visibleEntities
      .slice(0, 10)
      .map((entity) => ({ id: entity.id, key: entity.key, name: entity.name })),
    behaviourChanges,
    unexpectedBehaviourChanges,
    statements,
  }
  return { data, error: null }
}
