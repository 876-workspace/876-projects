import type { DevelopmentResumeResult } from '@876/projects/contracts'
import { guidanceSessionKey } from './work-session'

type ResumeObservation = {
  calls: number
  ready: boolean
  context: DevelopmentResumeResult | null
}
const observations = new Map<string, ResumeObservation>()
const sectionReads: Record<string, string> = {
  issue_get: 'issue',
  issue_brief: 'issue',
  issue_plan_get: 'plan',
  run_tasks_list: 'tasks',
  execution_runtime_state_get: 'runtime',
  runs_list: 'run',
}

/** Diagnostic only: never reject reads or infer semantic work from telemetry. */
export function observeResumeTool(
  name: string,
  access: 'read' | 'write' | undefined,
  result?: DevelopmentResumeResult
) {
  const key = guidanceSessionKey()
  if (!key) return
  if (!observations.has(key)) {
    if (observations.size >= 256)
      observations.delete(observations.keys().next().value!)
    observations.set(key, { calls: 0, ready: false, context: null })
  }
  const observation = observations.get(key)!
  if (!result) {
    if (!observation.ready) observation.calls++
    if (access === 'write' && name !== 'development_resume')
      observation.context = null
    return
  }
  const metric =
    result.status === 'ready'
      ? result.runtime?.reusedExecution
        ? 'resume.reused_execution'
        : 'resume.created_successor_execution'
      : result.status === 'ambiguous'
        ? 'resume.ambiguous'
        : result.status === 'runtime-repair-required'
          ? 'resume.runtime_degraded'
          : null
  if (metric)
    console.error(
      JSON.stringify({
        metric,
        run: result.assignment?.run.id,
        execution: result.runtime?.executionId,
      })
    )
  if (
    Object.values(result.implementationContext).some(
      (section) => section.truncated
    )
  )
    console.error(
      JSON.stringify({
        metric: 'resume.context_truncated',
        execution: result.runtime?.executionId,
      })
    )
  if (result.status === 'ready') {
    console.error(
      JSON.stringify({
        metric: 'projects.mcp.resume_startup_calls',
        calls: observation.ready ? 1 : observation.calls,
        run: result.assignment?.run.id,
        execution: result.runtime?.executionId,
      })
    )
    observation.ready = true
    observation.context = result
  }
}

export function observeResumeRead(name: string, input: unknown) {
  const key = guidanceSessionKey()
  const context = key ? observations.get(key)?.context : null
  const section = sectionReads[name]
  if (
    !context?.assignment ||
    !context.runtime ||
    !section ||
    !input ||
    typeof input !== 'object'
  )
    return
  const args = input as Record<string, unknown>
  const issue = context.implementationContext.issue?.data
  const target = args.ref ?? args.issue
  const matchesIssue =
    target === context.assignment.run.issueId || target === issue?.identifier
  const matchesRun = (args.run ?? args.runId) === context.assignment.run.id
  const matchesTarget =
    section === 'runtime'
      ? args.executionId === undefined ||
        args.executionId === context.runtime.executionId
      : matchesIssue || matchesRun
  if (!matchesTarget) return
  const returned =
    section === 'runtime' ||
    section === 'run' ||
    context.unchanged.includes(section) ||
    Object.entries(context.implementationContext).some(
      ([key, value]) =>
        key === section && value.authoritative && !value.truncated
    )
  if (returned)
    console.error(
      JSON.stringify({
        metric: 'projects.mcp.redundant_resume_read',
        tool: name,
        execution: context.runtime.executionId,
        run: context.assignment.run.id,
        contextVersion: context.contextVersion,
        reason: 'authoritative-context-without-intervening-mutation',
      })
    )
}
