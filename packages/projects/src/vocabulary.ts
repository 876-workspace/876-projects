/**
 * Vocabulary manifest: single source of truth for Projects product
 * terminology. UI, MCP, search, docs, and tests all read this module.
 *
 * Canonical spec: docs/projects/domain-model.md.
 * Concept keys are the canonical identifiers. There is no legacy
 * compatibility layer: storage, API fields, tool names, routes, and labels
 * all use these terms directly (PROJ-661).
 */

export const VOCABULARY_VERSION = 4

export type ConceptKey =
  | 'project'
  | 'goal'
  | 'milestone'
  | 'issue'
  | 'plan'
  | 'cycle'
  | 'run'
  | 'runStep'
  | 'execution'
  | 'brief'
  | 'executionReport'
  | 'verification'
  | 'session'

export type ConceptLayer =
  'planning' | 'scheduling' | 'execution' | 'evidence' | 'knowledge'

export interface TermLabel {
  singular: string
  plural: string
}

export interface TermDefinition {
  layer: ConceptLayer
  label: TermLabel
  qualifiedLabel?: TermLabel
  /** Human-facing, one sentence. */
  definition: string
  /** Precise agent-facing definition. */
  agentDefinition: string
  notToBeConfusedWith: ConceptKey[]
  /** Vocabulary version that introduced the label. */
  since: number
}

export const vocabulary = {
  project: {
    layer: 'planning',
    label: { singular: 'Project', plural: 'Projects' },
    definition:
      'A durable workspace for an independently managed body of work.',
    agentDefinition: 'A Project owns Goals, Milestones, Cycles, and Issues.',
    notToBeConfusedWith: [],
    since: 3,
  },
  goal: {
    layer: 'planning',
    label: { singular: 'Goal', plural: 'Goals' },
    definition: 'A substantial body of work broken down into related Issues.',
    agentDefinition:
      'The `goal` work-item type. Say Goal to users; use `goal` in tool calls.',
    notToBeConfusedWith: ['milestone'],
    since: 3,
  },
  milestone: {
    layer: 'planning',
    label: { singular: 'Milestone', plural: 'Milestones' },
    definition:
      'A result the project is pursuing. Groups Issues by purpose, not time.',
    agentDefinition:
      'The Milestone entity. Not a Run Step. Not a Cycle. Run-local stages are Steps.',
    notToBeConfusedWith: ['runStep', 'cycle'],
    since: 3,
  },
  issue: {
    layer: 'planning',
    label: { singular: 'Issue', plural: 'Issues' },
    definition: 'The durable, schedulable unit of work.',
    agentDefinition:
      'An Issue may belong to a Goal and contribute to a Milestone; neither is required.',
    notToBeConfusedWith: [],
    since: 3,
  },
  plan: {
    layer: 'planning',
    label: { singular: 'Plan', plural: 'Plans' },
    definition: "The durable plan for how an Issue's work should be done.",
    agentDefinition:
      'Wiki-backed and revisioned. A harness plan mode is not a Projects Plan.',
    notToBeConfusedWith: [],
    since: 3,
  },
  cycle: {
    layer: 'scheduling',
    label: { singular: 'Cycle', plural: 'Cycles' },
    definition: 'A recurring scheduling window. Answers when work is intended.',
    agentDefinition:
      'Never create or assign a Cycle unless the user mentions timing or the project already schedules this kind of work in Cycles.',
    notToBeConfusedWith: ['milestone'],
    since: 3,
  },
  run: {
    layer: 'execution',
    label: { singular: 'Run', plural: 'Runs' },
    definition: 'One implementation attempt for an Issue.',
    agentDefinition:
      'External CI/workflow/test runs are always qualified; unqualified Run is a Projects Run.',
    notToBeConfusedWith: [],
    since: 3,
  },
  runStep: {
    layer: 'execution',
    label: { singular: 'Step', plural: 'Steps' },
    definition: 'A bounded stage of a Run.',
    agentDefinition:
      'A run-local execution stage inside one Run. Never a planning Milestone.',
    notToBeConfusedWith: ['milestone'],
    since: 3,
  },
  execution: {
    layer: 'execution',
    label: { singular: 'Execution', plural: 'Executions' },
    definition: "One agent's participation in one Run.",
    agentDefinition:
      'An agent (harness/worker identity) is not an Execution; an Execution is one participation, in a delegation tree.',
    notToBeConfusedWith: [],
    since: 3,
  },
  brief: {
    layer: 'execution',
    label: { singular: 'Brief', plural: 'Briefs' },
    definition: 'A bounded instruction assigned to an Execution.',
    agentDefinition:
      'Brief is the input to an Execution; avoid "goal" in Brief copy (use objective).',
    notToBeConfusedWith: [],
    since: 3,
  },
  executionReport: {
    layer: 'evidence',
    label: { singular: 'Report', plural: 'Reports' },
    qualifiedLabel: {
      singular: 'Execution Report',
      plural: 'Execution Reports',
    },
    definition: 'A durable account of what an Execution did. Partial or final.',
    agentDefinition:
      'The output of an Execution. Use Execution Report on global surfaces and Report within a Run. Distinct from the Reports analytics area. Never rewrite stored report text.',
    notToBeConfusedWith: [],
    since: 3,
  },
  verification: {
    layer: 'evidence',
    label: { singular: 'Verification', plural: 'Verifications' },
    definition: 'Structured evidence that expected checks passed or failed.',
    agentDefinition:
      'Attached to a Run, optionally scoped. States use Result/Status wording, never Milestone.',
    notToBeConfusedWith: [],
    since: 3,
  },
  session: {
    layer: 'execution',
    label: { singular: 'Session', plural: 'Sessions' },
    definition: 'The runtime connection of an agent. Advanced terminology.',
    agentDefinition:
      'A Session is not a Run and not an Execution; never use in planning copy.',
    notToBeConfusedWith: ['run', 'execution'],
    since: 3,
  },
} satisfies Record<ConceptKey, TermDefinition>

export interface TermDisplayOptions {
  plural?: boolean
  qualified?: boolean
}

/** UI helper: singular/plural forms. No hard-coded nouns. */
export function termLabel(
  concept: ConceptKey,
  opts?: TermDisplayOptions
): string {
  const def: TermDefinition = vocabulary[concept]
  const label = opts?.qualified ? (def.qualifiedLabel ?? def.label) : def.label
  return opts?.plural ? label.plural : label.singular
}

/** Generate the terminology table (docs are generated, not hand-kept). */
export function generateTerminologyTable(): string {
  const header = '| Product term | Definition |\n|---|---|'
  const rows = (Object.keys(vocabulary) as ConceptKey[]).map((key) => {
    const def = vocabulary[key]
    return `| ${def.label.singular} | ${def.definition} |`
  })
  return [header, ...rows].join('\n')
}

/** Generate the agent instruction block for MCP server instructions. */
export function agentVocabularyBlock(): string {
  return `## Projects vocabulary (v${VOCABULARY_VERSION})

${(Object.keys(vocabulary) as ConceptKey[])
  .map((key) => {
    const def = vocabulary[key]
    return `- **${def.label.singular}:** ${def.definition} ${def.agentDefinition}`
  })
  .join('\n')}

Rules
1. A Goal is work you break down into Issues. A Milestone is a result you can
   observe once enough work is done. An Issue may belong to a Goal and
   contribute to a Milestone. Neither is required.
2. A Milestone is not a Step. Steps are stages inside a Run (execution).
   Milestones are project-level (planning).
3. A Cycle answers "when." Do not create or assign a Cycle unless the user
   mentions timing or the project already schedules this kind of work in Cycles.
4. Do not create a Milestone per Issue. Attach to an existing Milestone when one
   fits.
5. Bugs and single changes do not need a Goal.
6. An agent (for example a coding harness) is not an Execution. An Execution is
   one agent's participation in one Run.
7. Your own "plan mode" is not a Projects Plan.
8. Tool names, field names, and enum values use these exact terms.
9. Never rewrite stored text. When quoting historical records, quote verbatim.
10. In compact context, run-local stages go in the \`steps\` field and the
    Issue's planning result goes in \`projectMilestone\`. There is no
    \`milestones\` alias field.
11. Run results use Result wording (completed, partial, blocked, failed,
    canceled). Verification checks use passed, failed, or skipped. Milestone
    wording never appears in states.`
}
