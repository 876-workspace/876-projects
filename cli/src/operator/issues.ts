import {
  ISSUE_PRIORITIES,
  issueListFilters,
  issueListQuery,
  type CreateIssueInput,
  type ListIssuesQuery,
  type UpdateIssueInput,
} from '@876/projects/contracts'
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
  splitList,
  stringOption,
  unwrap,
  type OperatorContext,
  type OptionSpec,
  type ParsedOptions,
} from './shared.js'

const usage = [
  '       eight76 issues list [--project <id|key>] [--team <id>] [--status <key>] [--priority <priority>] [--assignee <id>] [--q <text>] [--limit <n>] [--after <id>] [--include-archived] [--json]',
  '       eight76 issues show <ID|key> [--json]',
  '       eight76 issues create --title <title> [--project <id|key>] [--team <id>] [--summary <text>] [--description <text>] [--status <key>] [--priority <priority>] [--assignee <id>] [--type <key>] [--json]',
  '       eight76 issues update <ID|key> [--title <title>] [--description <text|null>] [--status <key>] [--priority <priority>] [--expected-revision <n>] [--json]',
  '       eight76 issues archive|restore|delete <ID|key> [--yes for delete] [--json]',
]

const FIELDS = {
  title: { type: 'string' },
  project: { type: 'string' },
  team: { type: 'string' },
  description: { type: 'string' },
  summary: { type: 'string' },
  status: { type: 'string' },
  priority: { type: 'string' },
  assignee: { type: 'string' },
  type: { type: 'string' },
} as const

const filterFlags = Object.entries(issueListFilters.shape).map(
  ([key, schema]) => ({
    key,
    flag: key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()),
    description: schema.description,
  })
)

function listFilters(parsed: ParsedOptions) {
  const values: Record<string, unknown> = {}
  for (const { key, flag } of filterFlags) {
    const value = stringOption(parsed, flag)
    if (value === undefined) continue
    if (key === 'blocked' || key === 'claimed') {
      if (value !== 'true' && value !== 'false')
        throw new OperatorUsageError('--' + flag + ' must be true or false')
      values[key] = value === 'true'
    } else
      values[key] =
        value.includes(',') && key !== 'view' ? splitList([value]) : value
  }
  // "me" and saved views are read as the signed-in person.
  const asViewer =
    values.view !== undefined ||
    Object.values(values).some((value) => [value].flat().includes('me'))
  try {
    return { query: issueListQuery(issueListFilters.parse(values)), asViewer }
  } catch (error) {
    throw new OperatorUsageError(
      error instanceof Error ? error.message : String(error)
    )
  }
}

export const ISSUES_USAGE = [
  ...usage,
  'List filters accept comma-separated values. For durations use --completed-since=-P7D.',
  ...filterFlags.map(
    ({ flag, description }) => '       --' + flag + '  ' + description
  ),
]

const OPTIONS: Record<string, OptionSpec> = {
  list: {
    ...Object.fromEntries(
      filterFlags.map(({ flag }) => [flag, { type: 'string' as const }])
    ),
    project: { type: 'string' },
    q: { type: 'string' },
    limit: { type: 'string' },
    after: { type: 'string' },
    'include-archived': { type: 'boolean' },
  },
  show: {},
  create: FIELDS,
  update: { ...FIELDS, 'expected-revision': { type: 'string' } },
  archive: {},
  restore: {},
  delete: { yes: { type: 'boolean' } },
}

function numberOption(name: string, raw: string, min: number, max: number) {
  const value = Number(raw)
  if (
    !/^\d+$/.test(raw) ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw new OperatorUsageError(
      `--${name} must be an integer between ${min} and ${max}`
    )
  return value
}

function mutationFields(input: ParsedOptions): Partial<CreateIssueInput> {
  const body: Partial<CreateIssueInput> = {}
  const title = stringOption(input, 'title')
  const project = stringOption(input, 'project')
  const team = stringOption(input, 'team')
  const description = stringOption(input, 'description')
  const summary = stringOption(input, 'summary')
  const status = stringOption(input, 'status')
  const priority = stringOption(input, 'priority')
  const assignee = stringOption(input, 'assignee')
  const type = stringOption(input, 'type')
  if (title !== undefined) {
    if (!title.trim()) throw new OperatorUsageError('--title must not be empty')
    body.title = title.trim()
  }
  if (project !== undefined) body.projectId = nullableString(project)
  if (team !== undefined) body.teamId = team
  if (description !== undefined) body.description = nullableString(description)
  if (summary !== undefined) body.summary = nullableString(summary)
  if (status !== undefined) body.status = status
  if (priority !== undefined)
    body.priority = enumValue('priority', priority, ISSUE_PRIORITIES)
  if (assignee !== undefined) body.assigneeUserId = nullableString(assignee)
  if (type !== undefined) body.typeKey = type
  return body
}

function line(issue: { identifier: string; title: string; status: string }) {
  return `${issue.identifier} ${issue.title} [${issue.status}]`
}

export async function commandIssues(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [command, ...rest] = args
  if (!command || !Object.hasOwn(OPTIONS, command)) {
    context.out.log(ISSUES_USAGE.join('\n'))
    return 2
  }

  return runOperator(context, rest, OPTIONS[command]!, async (api, parsed) => {
    const { out } = context
    const org = api.organizationId
    const issues = api.projects.issues
    const positional = command !== 'list' && command !== 'create'
    if (parsed.positionals.length > (positional ? 1 : 0))
      throw new OperatorUsageError('Unexpected positional argument.')
    if (command === 'list') {
      const rawLimit = stringOption(parsed, 'limit')
      const filters = listFilters(parsed)
      const query: ListIssuesQuery & { actorUserId?: string } = {
        ...filters.query,
        ...(filters.asViewer && api.userId ? { actorUserId: api.userId } : {}),
        project: stringOption(parsed, 'project'),
        q: stringOption(parsed, 'q'),
        limit:
          rawLimit === undefined
            ? undefined
            : numberOption('limit', rawLimit, 1, 100),
        startingAfter: stringOption(parsed, 'after'),
        ...(flagOption(parsed, 'include-archived')
          ? { includeArchived: true }
          : {}),
      }
      const list = unwrap(out, await issues.list(org, query))
      if (!list) return 1
      const entries = list.data.map(line)
      if (!entries.length) entries.push('No issues found.')
      if (list.total_count != null)
        entries.unshift(list.total_count + ' matching Issues.')
      const last = list.data.at(-1)
      if (list.has_more && last)
        entries.push(
          `More results: use --after ${last.id} with the same filters.`
        )
      emit(out, parsed, list, entries)
      return 0
    }

    if (command === 'create') {
      const issue = unwrap(
        out,
        await issues.create(org, {
          ...mutationFields(parsed),
          title: requireOption(parsed, 'title').trim(),
          ...(api.userId ? { creatorUserId: api.userId } : {}),
        })
      )
      if (!issue) return 1
      emit(out, parsed, issue, [line(issue)])
      return 0
    }

    const ref = requirePositional(parsed, 0, 'issue ID or key')
    if (command === 'update') {
      const fields = mutationFields(parsed)
      if (!Object.keys(fields).length)
        throw new OperatorUsageError('Pass at least one Issue field to update.')
      const revisionOption = stringOption(parsed, 'expected-revision')
      const issueNow =
        revisionOption === undefined
          ? unwrap(out, await issues.retrieve(org, ref))
          : null
      if (revisionOption === undefined && !issueNow) return 1
      const expectedRevision = issueNow
        ? issueNow.revision
        : numberOption(
            'expected-revision',
            revisionOption!,
            0,
            Number.MAX_SAFE_INTEGER
          )
      const update: UpdateIssueInput = {
        ...fields,
        expectedRevision,
        ...(api.userId ? { actorUserId: api.userId } : {}),
      }
      const issue = unwrap(
        out,
        await issues.update(org, issueNow?.id ?? ref, update)
      )
      if (!issue) return 1
      emit(out, parsed, issue, [line(issue)])
      return 0
    }

    if (command === 'archive' || command === 'restore') {
      const issue = unwrap(
        out,
        await issues[command](
          org,
          ref,
          api.userId ? { actor: { type: 'user', id: api.userId } } : {}
        )
      )
      if (!issue) return 1
      emit(out, parsed, issue, [
        `${command === 'archive' ? 'Archived' : 'Restored'} ${line(issue)}`,
      ])
      return 0
    }

    const issue = unwrap(out, await issues.retrieve(org, ref))
    if (!issue) return 1
    if (command === 'show') {
      emit(out, parsed, issue, [
        line(issue),
        ...(issue.description ? [issue.description] : []),
      ])
      return 0
    }

    const stop = confirmGuard(parsed, out, 'issues delete', [
      `Permanently delete ${line(issue)} (ID: ${issue.id}). Use issues archive instead for a reversible change.`,
    ])
    if (stop !== null) return stop
    const deleted = unwrap(out, await issues.delete(org, issue.id))
    if (!deleted) return 1
    emit(out, parsed, deleted, [`Deleted ${issue.identifier}.`])
    return 0
  })
}
