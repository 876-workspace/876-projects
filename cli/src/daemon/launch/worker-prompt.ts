import {
  removeTriggerWords,
  type FeaturePolicy,
} from '@876/projects/agent-features'
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import type { Brief, ProjectsClient } from '@876/projects'
import {
  SHARED_AGENT_LINES,
  type AgentTypeDefinition,
} from '@876/projects/agent-types'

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

/**
 * The todo line for a coding tool. Claude Code has no todo tool when launched,
 * so it sends its list itself, and gets no line without the 876 tools.
 */
function todoLines(
  harness: string | undefined,
  includeBriefBody: boolean | undefined
): string[] {
  if (!harness || harnessCatalogKey(harness) !== 'claude-code')
    return [SHARED_AGENT_LINES.todo]
  return includeBriefBody ? [] : [SHARED_AGENT_LINES.todoWithSession]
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

/**
 * The first prompt of a launched session, from its agent type: the type's
 * own lines and rights, then the lines every type shares, written once.
 */
export function buildLaunchPreamble({
  type,
  brief,
  cwd,
  continuationNote,
  includeBriefBody,
  harness,
  goal,
}: WorkerPreambleParams & {
  type: AgentTypeDefinition
  harness?: string
  goal?: FeaturePolicy
}): string {
  const objective = goalObjective({ brief, harness, goal })
  const briefBody = includeBriefBody ? brief.bodyMarkdown?.trim() : ''
  const orchestrator = type.authority === 'orchestrator'
  const workLine = `Work in ${cwd}.${type.bounds ? ` ${type.bounds}` : ''}`
  const opening = orchestrator
    ? [
        `You are ${type.calledAs} of this delivery for 876 Projects, on Brief ${brief.key} ("${brief.title}"), id ${brief.id}.`,
        `Objective: ${brief.objective || 'as the Brief says'}`,
        `First call the 876-projects tool projects_context with brief "${brief.id}". It is your full assignment and records you on the Brief.`,
        workLine,
      ]
    : [
        `You are ${type.calledAs} for 876 Projects on Brief ${brief.key} ("${brief.title}"), id ${brief.id}.`,
        `First call the 876-projects tool projects_context with brief "${brief.id}". It is your full assignment and records you on the Brief.`,
        `Objective: ${brief.objective || 'as the Brief says'}`,
        `Scope: ${brief.scopePaths.length ? brief.scopePaths.join(', ') : 'as the Brief says'}. Do not edit: ${brief.forbiddenPaths.length ? brief.forbiddenPaths.join(', ') : 'nothing listed'}.`,
        workLine,
      ]
  return [
    ...(objective
      ? [
          `Before anything else, call create_goal with this objective: ${objective}`,
        ]
      : []),
    ...opening,
    ...type.instructions,
    ...(type.extraInstructions ? [type.extraInstructions] : []),
    ...todoLines(harness, includeBriefBody),
    ...(type.edits === 'all' && !orchestrator
      ? [SHARED_AGENT_LINES.check]
      : []),
    SHARED_AGENT_LINES.report,
    SHARED_AGENT_LINES.refusal,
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
