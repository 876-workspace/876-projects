import 'server-only'
import { cache } from 'react'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import { projects } from '@/lib/clients/projects'
import {
  loadIssue,
  loadProject,
  loadRun,
  loadRunExecutions,
  loadRunTaskRollups,
  loadRunTasks,
} from '@/lib/records/loaders'
import type {
  DeliveryRunQuery,
  DeliveryRunResult,
  DeliveryRunSources,
} from '@/types/delivery-run-detail'
import { parseActivityParams } from '@/features/activity/activity-params'
import { buildUsageSummaryQueryForRun } from '../components/timeline/timeline-model.js'

/** A run's spend, shared by its header and its overview. */
export const loadRunUsage = cache(async (orgId: string, runId: string) => {
  const run = await loadRun(orgId, runId)
  return run.error
    ? run
    : projects.delivery.usage.summary(
        orgId,
        buildUsageSummaryQueryForRun(run.data, nowUnixSeconds())
      )
})

export function startDeliveryRun(
  orgId: string,
  runId: string,
  query: DeliveryRunQuery = {},
  includeArchives = false
): DeliveryRunSources {
  const delivery = projects.delivery
  const history = parseActivityParams(query)
  const run = loadRun(orgId, runId)
  const sources: DeliveryRunSources = {
    run,
    trackingContext:
      query.section === undefined || query.section === 'overview'
        ? delivery.runs.compactContext(orgId, runId)
        : Promise.resolve(null),
    plan: delivery.plans.getForRun(orgId, runId, {
      includeBody: query.readPlan === 'true',
    }),
    issue: run.then((result) =>
      result.error ? result : loadIssue(orgId, result.data.issueId)
    ),
    project: run.then((result) =>
      result.error ? result : loadProject(orgId, result.data.projectId)
    ),
    criteria: run.then((result) =>
      result.error
        ? result
        : delivery.acceptanceCriteria.list(orgId, result.data.issueId)
    ),
    development: run.then((result) =>
      result.error
        ? result
        : projects.developmentLinks.list(orgId, result.data.issueId)
    ),
    steps: delivery.steps.list(orgId, runId),
    tasks: loadRunTasks(orgId, runId),
    briefs: delivery.briefs.list(orgId, runId),
    decisions: delivery.decisions.list(orgId, runId),
    executions: loadRunExecutions(orgId, runId),
    checks: delivery.verifications.list(orgId, runId),
    reports: delivery.reports.listByRun(orgId, runId, {
      limit: 100,
      startingAfter: query.reportCursor,
    }),
    activity: delivery.runs.activity(orgId, runId, {
      limit: 30,
      kind: history.kind,
      actor: history.actor,
      startingAfter: history.cursor,
    }),
    taskRollups: loadRunTaskRollups(orgId, runId),
    usageSummary: loadRunUsage(orgId, runId),
    transcripts: includeArchives
      ? delivery.agentArtifacts.listTranscriptsForRun(orgId, runId)
      : Promise.resolve({ data: [], error: null }),
    traces: includeArchives
      ? delivery.agentArtifacts.listTracesForRun(orgId, runId)
      : Promise.resolve({ data: [], error: null }),
    capturePolicy: includeArchives
      ? run.then((result) =>
          result.error
            ? { data: null, error: result.error }
            : delivery.policy.retrieve(orgId, result.data.projectId)
        )
      : Promise.resolve(null),
  }
  // Observe eager reads immediately. Each section still awaits its original
  // promise and exposes unexpected failures through its render boundary.
  void Promise.allSettled(Object.values(sources))
  return sources
}

export async function loadDeliveryRun(
  orgId: string,
  runId: string,
  query: DeliveryRunQuery = {}
): Promise<DeliveryRunResult> {
  const source = startDeliveryRun(orgId, runId, query)
  const [
    run,
    plan,
    issue,
    project,
    criteria,
    development,
    steps,
    tasks,
    briefs,
    decisions,
    executions,
    checks,
    reports,
    activity,
    taskRollups,
    usageSummary,
  ] = await Promise.all([
    source.run,
    source.plan,
    source.issue,
    source.project,
    source.criteria,
    source.development,
    source.steps,
    source.tasks,
    source.briefs,
    source.decisions,
    source.executions,
    source.checks,
    source.reports,
    source.activity,
    source.taskRollups,
    source.usageSummary,
  ])
  if (run.error) return run
  return {
    data: {
      run: run.data,
      plan,
      issue,
      project,
      criteria,
      development,
      steps,
      tasks,
      briefs,
      decisions,
      executions,
      checks,
      reports,
      activity,
      taskRollups,
      usageSummary,
    },
    error: null,
  }
}
