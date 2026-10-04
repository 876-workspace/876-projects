import 'server-only'
import { projects } from '@/lib/clients/projects'

export async function loadIssueDeliveryWorkspace(
  orgId: string,
  issueRef: string,
  runId?: string
) {
  const runs = await projects.delivery.runs.list(orgId, issueRef)
  if (runs.error) return { runs, detail: null }
  const orderedRuns = [...runs.data.data].sort((a, b) => b.number - a.number)
  const run = runId
    ? orderedRuns.find((item) => item.id === runId)
    : orderedRuns[0]
  if (!run) return { runs, detail: null }
  const [
    steps,
    briefs,
    executions,
    reports,
    checks,
    decisions,
    development,
    wikiPages,
    repositoryLinks,
    repositories,
  ] = await Promise.all([
    projects.delivery.steps.list(orgId, run.id),
    projects.delivery.briefs.list(orgId, run.id),
    projects.delivery.executions.list(orgId, run.id),
    projects.delivery.reports.listByRun(orgId, run.id, { limit: 100 }),
    projects.delivery.verificationChecks.list(orgId, run.id),
    projects.delivery.decisions.list(orgId, run.id),
    projects.developmentLinks.list(orgId, issueRef),
    projects.wiki.summaries(orgId, run.projectId, {
      implementationRunId: run.id,
      limit: 50,
    }),
    projects.delivery.repositories.listByProject(orgId, run.projectId),
    projects.delivery.repositories.list(orgId),
  ])
  return {
    runs,
    detail: {
      run,
      steps,
      briefs,
      executions,
      reports,
      checks,
      decisions,
      development,
      wikiPages,
      repositoryLinks,
      repositories,
    },
  }
}
