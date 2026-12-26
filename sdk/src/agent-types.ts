import { z } from 'zod'

/**
 * One definition per agent type (Decision 1): its name, its rights, the
 * checks it needs and its instructions. Every surface that launches an agent
 * reads this table; no other list of roles carries rules.
 */
export const AGENT_TYPE_KEYS = [
  'orchestrator',
  'implementer',
  'reviewer',
  'verifier',
  'researcher',
  'planner',
  'documenter',
] as const
export type AgentTypeKey = (typeof AGENT_TYPE_KEYS)[number]

/** Which files a type may change. */
export type AgentTypeEdits = 'all' | 'plans' | 'docs' | 'none'

export type AgentTypeDefinition = {
  key: string
  /** The base type a custom type narrows; a built-in type is its own base. */
  base: AgentTypeKey
  name: string
  commits: boolean
  edits: AgentTypeEdits
  needsPackages: boolean
  /** `none`: it stands on its own; `caller`: it runs under the session that launched it. */
  parent: 'none' | 'caller'
  authority: 'orchestrator' | 'worker'
  /** How its launch prompt addresses it: "a delegated reviewer". */
  calledAs: string
  /** What it may not do, said on the line that names its folder. */
  bounds: string | null
  /** The lines its launch prompt adds for this type. */
  instructions: readonly string[]
  /** Extra instructions set in `delegation.agentTypes`. */
  extraInstructions?: string
  /** Default model route set in `delegation.agentTypes`: `harness:model` or a model id. */
  route?: string
}

const NO_CHANGES =
  'Do not change any file. Read, run read-only commands, and report what you found.'
const NO_COMMIT_ORCHESTRATOR =
  'Do not commit, push, merge or deploy. Launch workers with eight76 delegate and review their changes.'
const WORKER_BOUNDS =
  'Do not commit, push, switch branches, stash or reset. Run formatters and lint fixes only on files you changed.'

export const AGENT_TYPES: Readonly<Record<AgentTypeKey, AgentTypeDefinition>> =
  {
    orchestrator: {
      key: 'orchestrator',
      base: 'orchestrator',
      name: 'Orchestrator',
      commits: true,
      edits: 'all',
      needsPackages: false,
      parent: 'none',
      authority: 'orchestrator',
      calledAs: 'the orchestrator',
      bounds: null,
      instructions: [
        'You may commit and push the branches of this delivery. Merge or deploy only when an approval in projects_context or the person who launched you says so.',
        'Launch workers with eight76 delegate, review their changes, and commit them yourself.',
      ],
    },
    implementer: {
      key: 'implementer',
      base: 'implementer',
      name: 'Implementer',
      commits: false,
      edits: 'all',
      needsPackages: true,
      parent: 'caller',
      authority: 'worker',
      calledAs: 'a delegated worker',
      bounds: WORKER_BOUNDS,
      instructions: [],
    },
    reviewer: {
      key: 'reviewer',
      base: 'reviewer',
      name: 'Reviewer',
      commits: false,
      edits: 'none',
      needsPackages: false,
      parent: 'caller',
      authority: 'worker',
      calledAs: 'a delegated reviewer',
      bounds: NO_CHANGES,
      instructions: [
        'Review the change against its Brief and report each finding with its file and line.',
      ],
    },
    verifier: {
      key: 'verifier',
      base: 'verifier',
      name: 'Verifier',
      commits: false,
      edits: 'none',
      needsPackages: true,
      parent: 'caller',
      authority: 'worker',
      calledAs: 'a delegated verifier',
      bounds: NO_CHANGES,
      instructions: [
        'Run the checks the Brief names and report each as command, result, and observed or not run.',
      ],
    },
    researcher: {
      key: 'researcher',
      base: 'researcher',
      name: 'Researcher',
      commits: false,
      edits: 'none',
      needsPackages: false,
      parent: 'caller',
      authority: 'worker',
      calledAs: 'a delegated researcher',
      bounds: NO_CHANGES,
      instructions: ['Answer the question of the Brief with sources.'],
    },
    planner: {
      key: 'planner',
      base: 'planner',
      name: 'Planner',
      commits: false,
      edits: 'plans',
      needsPackages: false,
      parent: 'caller',
      authority: 'worker',
      calledAs: 'a delegated planner',
      bounds: `Change only files under plans/. ${WORKER_BOUNDS}`,
      instructions: [],
    },
    documenter: {
      key: 'documenter',
      base: 'documenter',
      name: 'Writer',
      commits: false,
      edits: 'docs',
      needsPackages: false,
      parent: 'caller',
      authority: 'worker',
      calledAs: 'a delegated writer',
      bounds: `Change only documentation and 876 records. ${WORKER_BOUNDS}`,
      instructions: [],
    },
  }

/** Names a launch may use for a type besides its key. */
const TYPE_ALIASES: Readonly<Record<string, AgentTypeKey>> = {
  writer: 'documenter',
}

/** The lines every type's prompt shares, written once. */
export const SHARED_AGENT_LINES = {
  todo: "Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876.",
  claudeTodo:
    'Use TaskCreate and TaskUpdate for your plan. Load them with ToolSearch if needed. Hooks sync your list to 876 automatically.',
  todoWithSession:
    'Only if the native tools are unavailable, send the whole list as tasks in projects_session update with one in_progress item.',
  check:
    'Before reporting implementation work in a pnpm workspace, run the checks the Brief and its rules name, and only those. If they name none, run eight76 check --changed from your worktree. Report the exact commands and observed results.',
  report:
    'Before you stop for any reason, call the execution.report workflow (status final, or partial naming the blocker), then projects_session end.',
  refusal:
    'If 876 refuses a call or its tools are unavailable, do the work anyway, note the 876 problem in your report, and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.',
} as const

const EDITS_WORDS: Record<AgentTypeEdits, string> = {
  all: 'edits files',
  plans: 'edits plans/ only',
  docs: 'edits docs and records only',
  none: 'does not edit files',
}

const EDITS_ORDER: readonly AgentTypeEdits[] = ['none', 'plans', 'docs', 'all']
const editsWithin = (value: AgentTypeEdits, base: AgentTypeEdits) =>
  value === base ||
  value === 'none' ||
  (base === 'all' && EDITS_ORDER.includes(value))

const customTypeKey = z
  .string()
  .regex(
    /^[a-z][a-z0-9-]{1,39}$/,
    'a lowercase key such as "security-reviewer"'
  )
  .refine(
    (key) =>
      !(AGENT_TYPE_KEYS as readonly string[]).includes(key) &&
      !TYPE_ALIASES[key],
    'a key no built-in type uses'
  )

const typeChanges = {
  instructions: z.string().trim().max(2000).optional(),
  route: z.string().trim().min(1).max(200).optional(),
  needsPackages: z.boolean().optional(),
}

/**
 * `delegation.agentTypes`: changes to the built-in types and custom types
 * that narrow a base type. A value that would widen a base is refused here.
 */
export const agentTypesPreferenceSchema = z
  .strictObject({
    types: z
      .partialRecord(z.enum(AGENT_TYPE_KEYS), z.strictObject(typeChanges))
      .optional(),
    custom: z
      .array(
        z
          .strictObject({
            key: customTypeKey,
            name: z.string().trim().min(1).max(40),
            base: z.enum(AGENT_TYPE_KEYS),
            commits: z.boolean().optional(),
            edits: z.enum(['all', 'plans', 'docs', 'none']).optional(),
            ...typeChanges,
          })
          .superRefine((custom, ctx) => {
            const base = AGENT_TYPES[custom.base]
            if (custom.commits && !base.commits)
              ctx.addIssue({
                code: 'custom',
                path: ['commits'],
                message: `${base.name} may not commit, so ${custom.name} may not either.`,
              })
            if (custom.edits && !editsWithin(custom.edits, base.edits))
              ctx.addIssue({
                code: 'custom',
                path: ['edits'],
                message: `${custom.name} may not edit more than ${base.name}, which ${EDITS_WORDS[base.edits]}.`,
              })
          })
      )
      .max(20)
      .optional(),
  })
  .superRefine((value, ctx) => {
    const keys = (value.custom ?? []).map((custom) => custom.key)
    const repeated = keys.find((key, index) => keys.indexOf(key) !== index)
    if (repeated)
      ctx.addIssue({
        code: 'custom',
        path: ['custom'],
        message: `Custom type "${repeated}" is defined twice.`,
      })
  })
export type AgentTypesPreference = z.infer<typeof agentTypesPreferenceSchema>

/** `delegation.packageInstall`: what a launch does when its type needs packages. */
export const PACKAGE_INSTALL_MODES = ['install', 'ask', 'skip'] as const
export const packageInstallSchema = z.enum(PACKAGE_INSTALL_MODES)
export type PackageInstallMode = z.infer<typeof packageInstallSchema>

/**
 * The definition of a type name: a key, an alias such as `writer`, or a
 * custom type. Custom types never gain the authority, commits or edits their
 * base lacks: they are built from the base and only narrowed.
 */
export function resolveAgentType(
  name: string,
  preference?: AgentTypesPreference | null
): { type: AgentTypeDefinition } | { error: string } {
  const wanted = name.trim().toLowerCase()
  const key = (TYPE_ALIASES[wanted] ?? wanted) as AgentTypeKey
  const changes = (base: AgentTypeKey) => preference?.types?.[base] ?? {}
  if ((AGENT_TYPE_KEYS as readonly string[]).includes(key)) {
    const base = AGENT_TYPES[key]
    const changed = changes(key)
    return {
      type: {
        ...base,
        needsPackages: changed.needsPackages ?? base.needsPackages,
        ...(changed.instructions
          ? { extraInstructions: changed.instructions }
          : {}),
        ...(changed.route ? { route: changed.route } : {}),
      },
    }
  }
  const custom = preference?.custom?.find((entry) => entry.key === wanted)
  if (custom) {
    const base = AGENT_TYPES[custom.base]
    const edits =
      custom.edits && editsWithin(custom.edits, base.edits)
        ? custom.edits
        : base.edits
    return {
      type: {
        ...base,
        key: custom.key,
        name: custom.name,
        commits: base.commits && custom.commits !== false,
        edits,
        needsPackages: custom.needsPackages ?? base.needsPackages,
        calledAs:
          base.authority === 'orchestrator'
            ? `the ${custom.name.toLowerCase()}`
            : `a delegated ${custom.name.toLowerCase()}`,
        bounds:
          edits === 'none' && base.edits !== 'none' ? NO_CHANGES : base.bounds,
        instructions:
          base.commits && custom.commits === false
            ? [NO_COMMIT_ORCHESTRATOR]
            : base.instructions,
        ...(custom.instructions
          ? { extraInstructions: custom.instructions }
          : {}),
        ...(custom.route ? { route: custom.route } : {}),
      },
    }
  }
  const known = [
    ...AGENT_TYPE_KEYS,
    ...Object.keys(TYPE_ALIASES),
    ...(preference?.custom ?? []).map((entry) => entry.key),
  ]
  return {
    error: `Unknown agent type "${name}". Types: ${known.join(', ')}.`,
  }
}

/** The type of a launch that names none: its Brief's kind decides, else an implementer. */
export function agentTypeForBriefKind(
  kind: string | null | undefined
): AgentTypeKey {
  switch (kind) {
    case 'review':
      return 'reviewer'
    case 'research':
      return 'researcher'
    case 'verification':
      return 'verifier'
    case 'documentation':
      return 'documenter'
    case 'plan':
      return 'planner'
    default:
      return 'implementer'
  }
}

/** What a type may do, in a few words, for the settings list and the launch line. */
export function describeAgentType(type: AgentTypeDefinition): string {
  const edits = EDITS_WORDS[type.edits]
  return [
    type.commits ? 'commits and pushes' : 'does not commit',
    edits,
    type.needsPackages ? 'needs packages' : null,
  ]
    .filter(Boolean)
    .join(', ')
}

/** The launch route a type's `route` names: `harness:model`, or a model on any harness. */
export function agentTypeRoute(route: string): {
  harness?: string
  model: string
} {
  const at = route.indexOf(':')
  return at > 0
    ? { harness: route.slice(0, at).trim(), model: route.slice(at + 1).trim() }
    : { model: route.trim() }
}
