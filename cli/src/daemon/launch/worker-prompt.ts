import {
  removeTriggerWords,
  type FeaturePolicy,
} from '@876/projects/agent-features'
import type { Brief, ProjectsClient } from '@876/projects'

export type WorkerPreambleParams = {
  brief: Pick<
    Brief,
    'key' | 'title' | 'id' | 'objective' | 'scopePaths' | 'forbiddenPaths'
  > & { bodyMarkdown?: string | null }
  cwd: string
  continuationNote?: string | null
  /** Include full Brief text inline when the worker route lacks 876 MCP tools. */
  includeBriefBody?: boolean
}

/** The Brief an Execution works on, or the reason it could not be read. */
export async function loadLaunchBrief(
  projects: Pick<ProjectsClient, 'delivery'>,
  organizationId: string,
  execution: { briefId?: string | null },
  executionId: string
): Promise<{ ok: true; brief: Brief } | { ok: false; error: string }> {
  const result = execution.briefId
    ? await projects.delivery.briefs.retrieve(organizationId, execution.briefId)
    : null
  if (!result || result.error)
    return {
      ok: false,
      error: result
        ? `Brief ${execution.briefId} could not be read: ${result.error.message}`
        : `Execution ${executionId} has no Brief.`,
    }
  return { ok: true, brief: result.data }
}

/** The goal objective the worker is asked to create, or null when no goal is requested. */
export function goalObjective({
  brief,
  harness,
  goal,
}: {
  brief: { objective?: string | null }
  harness?: string
  goal?: FeaturePolicy
}): string | null {
  if (harness !== 'codex' || goal !== 'allow') return null
  return brief.objective?.replace(/\s+/g, ' ').trim() || null
}

const TODO_LINE =
  "Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876."
const CHECK_LINE =
  'Before reporting implementation work in a pnpm workspace, run eight76 check --changed from your worktree as your main check, plus any checks required by the Brief. Report the exact commands and observed results.'
const REPORT_LINE =
  'Before you stop for any reason, call the execution.report workflow (status final, or partial naming the blocker), then projects_session end.'
const REFUSAL_LINE =
  'If 876 refuses a call or its tools are unavailable, do the work anyway, note the 876 problem in your report, and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.'

/**
 * The first prompt of a launched session, by its role: an orchestrator owns
 * its delivery and may commit; every other role is a delegated worker.
 */
export function buildLaunchPreamble({
  role,
  brief,
  cwd,
  continuationNote,
  includeBriefBody,
  harness,
  goal,
}: WorkerPreambleParams & {
  role: string | null | undefined
  harness?: string
  goal?: FeaturePolicy
}): string {
  const objective = goalObjective({ brief, harness, goal })
  const briefBody = includeBriefBody ? brief.bodyMarkdown?.trim() : ''
  const lines =
    role === 'orchestrator'
      ? [
          `You are the orchestrator of this delivery for 876 Projects, on Brief ${brief.key} ("${brief.title}"), id ${brief.id}.`,
          `Objective: ${brief.objective || 'as the Brief says'}`,
          `First call the 876-projects tool projects_context with brief "${brief.id}". It is your full assignment and records you on the Brief.`,
          `Work in ${cwd}.`,
          'You may commit and push the branches of this delivery. Merge or deploy only when an approval in projects_context or the person who launched you says so.',
          'Launch workers with eight76 delegate, review their changes, and commit them yourself.',
        ]
      : [
          `You are a delegated worker for 876 Projects on Brief ${brief.key} ("${brief.title}"), id ${brief.id}.`,
          `First call the 876-projects tool projects_context with brief "${brief.id}". It is your full assignment and records you on the Brief.`,
          `Objective: ${brief.objective || 'as the Brief says'}`,
          `Scope: ${brief.scopePaths.length ? brief.scopePaths.join(', ') : 'as the Brief says'}. Do not edit: ${brief.forbiddenPaths.length ? brief.forbiddenPaths.join(', ') : 'nothing listed'}.`,
          `Work in ${cwd}. Do not commit, push, switch branches, stash or reset. Run formatters and lint fixes only on files you changed.`,
        ]
  return [
    ...(objective
      ? [
          `Before anything else, call create_goal with this objective: ${objective}`,
        ]
      : []),
    ...lines,
    TODO_LINE,
    ...(role === 'orchestrator' ? [] : [CHECK_LINE]),
    REPORT_LINE,
    REFUSAL_LINE,
    ...(briefBody
      ? [
          '',
          // TODO(guidance): framing line introducing inline Brief body when 876 MCP tools are missing from the route (PROJ-160).
          'Full Brief (included because 876 MCP tools are not configured for this route):',
          briefBody,
        ]
      : []),
    ...(continuationNote?.trim()
      ? ['', 'Instructions for this launch:', continuationNote.trim()]
      : []),
  ].join('\n')
}

/** Removes feature keywords the project does not allow, noting each removal. */
export function guardWorkerPrompt(
  rawPrompt: string,
  allowedFeatures: Parameters<typeof removeTriggerWords>[1],
  warnings: string[]
): string {
  const guarded = removeTriggerWords(rawPrompt, allowedFeatures)
  for (const word of guarded.removed)
    warnings.push(
      `Removed a feature keyword that is not allowed here: ${word}.`
    )
  return guarded.text
}
