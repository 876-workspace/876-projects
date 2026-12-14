import type { CreateGoalInput, UpdateGoalInput } from '@876/projects/contracts'
import type { DelegationApi } from '../daemon/delegations.js'
import {
  confirmGuard,
  emit,
  enumValue,
  flagOption,
  nullableString,
  OperatorUsageError,
  requireOption,
  requirePositional,
  runOperator,
  stringOption,
  unwrap,
  type OperatorContext,
  type OptionSpec,
  type ParsedOptions,
} from './shared.js'

export const GOALS_USAGE = [
  '       eight76 goals list [--project <ID|key>] [--status open|completed|canceled] [--q <text>] [--json]',
  '       eight76 goals show <ID|key> [--project <ID|key>] [--json]',
  '       eight76 goals create --project <ID|key> --key <key> --name <name> [--summary <text>] [--description <text>] [--status <status>] [--json]',
  '       eight76 goals update <ID|key> [--project <ID|key>] [--name <name>] [--summary <text|null>] [--description <text|null>] [--status <status>] [--json]',
  '       eight76 goals delete <ID|key> [--project <ID|key>] [--clear-issues] [--yes] [--json]',
]

const PROJECT = { project: { type: 'string' } } as const
const FIELDS = {
  name: { type: 'string' },
  summary: { type: 'string' },
  description: { type: 'string' },
  status: { type: 'string' },
  'parent-goal-id': { type: 'string' },
} as const
const OPTIONS: Record<string, OptionSpec> = {
  list: { ...PROJECT, q: { type: 'string' }, status: { type: 'string' } },
  show: PROJECT,
  create: { ...PROJECT, ...FIELDS, key: { type: 'string' } },
  update: { ...PROJECT, ...FIELDS },
  delete: { ...PROJECT, 'clear-issues': { type: 'boolean' }, yes: { type: 'boolean' } },
}
const STATUSES = ['open', 'completed', 'canceled'] as const

function fields(parsed: ParsedOptions): UpdateGoalInput {
  const input: UpdateGoalInput = {}
  const name = stringOption(parsed, 'name')
  const summary = stringOption(parsed, 'summary')
  const description = stringOption(parsed, 'description')
  const status = stringOption(parsed, 'status')
  const parent = stringOption(parsed, 'parent-goal-id')
  if (name !== undefined) {
    if (!name.trim()) throw new OperatorUsageError('--name must not be empty')
    input.name = name.trim()
  }
  if (summary !== undefined) input.summary = nullableString(summary)
  if (description !== undefined) input.description = nullableString(description)
  if (status !== undefined) input.status = enumValue('status', status, STATUSES)
  if (parent !== undefined) input.parentGoalId = nullableString(parent)
  return input
}

async function resolveProject(
  api: DelegationApi, out: OperatorContext['out'], ref: string
): Promise<string | null> {
  if (ref.startsWith('prj_')) return ref
  const cursors = new Set<string>()
  let cursor: string | undefined
  for (;;) {
    const page = unwrap(out, await api.projects.projects.list(api.organizationId, {
      limit: 100, includeArchived: true, ...(cursor ? { startingAfter: cursor } : {}),
    }))
    if (!page) return null
    const hit = page.data.find((project) => project.key.toUpperCase() === ref.toUpperCase())
    if (hit) return hit.id
    const next = page.data.at(-1)?.id
    if (!page.has_more || !next || cursors.has(next)) break
    cursors.add(next)
    cursor = next
  }
  out.log(`Project not found: ${ref}`)
  return null
}

function goalLine(goal: { id: string; key: string; name: string; status: string }) {
  return `${goal.key} [${goal.id}] ${goal.name} (${goal.status})`
}

export async function commandGoals(args: string[], context: OperatorContext): Promise<number> {
  const [command, ...rest] = args
  if (!command || !Object.hasOwn(OPTIONS, command)) {
    context.out.log(GOALS_USAGE.join('\n'))
    return 2
  }

  return runOperator(context, rest, OPTIONS[command]!, async (api, parsed) => {
    const { out } = context
    const org = api.organizationId
    const goals = api.projects.goals
    const projectRef = stringOption(parsed, 'project')
    if ((command === 'list' || command === 'create') && parsed.positionals.length > 0 ||
        parsed.positionals.length > 1)
      throw new OperatorUsageError('Unexpected positional argument.')
    if (command === 'create' && !projectRef) requireOption(parsed, 'project')
    const projectId = projectRef ? await resolveProject(api, out, projectRef) : undefined
    if (projectRef && !projectId) return 1
    if (command === 'list') {
      const statusOption = stringOption(parsed, 'status')
      const status = statusOption === undefined ? undefined : enumValue('status', statusOption, STATUSES)
      const q = stringOption(parsed, 'q')
      if (q && !projectId) throw new OperatorUsageError('--q requires --project')
      const list = unwrap(out, projectId
        ? await goals.list(org, projectId, { status, q })
        : await goals.listAll(org, { status }))
      if (!list) return 1
      emit(out, parsed, list, list.data.length ? list.data.map(goalLine) : ['No goals found.'])
      return 0
    }

    if (command === 'create') {
      const input: CreateGoalInput = {
        ...fields(parsed),
        projectId: projectId!,
        key: requireOption(parsed, 'key'),
        name: requireOption(parsed, 'name').trim(),
      }
      if (!input.name) throw new OperatorUsageError('--name must not be empty')
      const goal = unwrap(out, await goals.create(org, {
        ...input, ...(api.userId ? { actorUserId: api.userId } : {}),
      }))
      if (!goal) return 1
      emit(out, parsed, goal, [goalLine(goal)])
      return 0
    }

    const ref = requirePositional(parsed, 0, 'goal ID or key')
    // A human-friendly key is only meaningful within the requested Project.
    let id = ref
    if (projectId) {
      const list = unwrap(out, await goals.list(org, projectId))
      if (!list) return 1
      const found = list.data.find((goal) => goal.id === ref || goal.key.toUpperCase() === ref.toUpperCase())
      if (!found) {
        out.log(`Goal not found in the requested Project: ${ref}`)
        return 1
      }
      id = found.id
    }
    if (command === 'update') {
      const input = fields(parsed)
      if (!Object.keys(input).length) throw new OperatorUsageError('Pass at least one Goal field to update.')
      const goal = unwrap(out, await goals.update(org, id, {
        ...input, ...(api.userId ? { actorUserId: api.userId } : {}),
      }))
      if (!goal) return 1
      emit(out, parsed, goal, [goalLine(goal)])
      return 0
    }

    const goal = unwrap(out, await goals.retrieve(org, id))
    if (!goal) return 1
    if (command === 'show') {
      emit(out, parsed, goal, [goalLine(goal), ...(goal.summary ? [goal.summary] : [])])
      return 0
    }

    const clearIssues = flagOption(parsed, 'clear-issues')
    const stop = confirmGuard(parsed, out, 'goals delete', [
      `Delete ${goalLine(goal)}.`,
      clearIssues ? 'Clear the associations of Issues linked to this Goal.' : 'Refuse deletion if Issues are still linked.',
    ])
    if (stop !== null) return stop
    const deleted = unwrap(out, await goals.delete(org, goal.id, {
      ...(clearIssues ? { clearIssues: true } : {}),
      ...(api.userId ? { actorUserId: api.userId } : {}),
    }))
    if (!deleted) return 1
    emit(out, parsed, deleted, [`Deleted Goal ${goal.key}; cleared ${deleted.clearedIssueCount} Issue links.`])
    return 0
  })
}
