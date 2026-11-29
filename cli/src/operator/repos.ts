import type {
  CreateRepositoryInput,
  UpdateRepositoryInput,
} from '@876/projects'

import {
  confirmGuard,
  emit,
  nullableString,
  OperatorUsageError,
  requireOption,
  requirePositional,
  runOperator,
  stringOption,
  unwrap,
  type OperatorContext,
  type ParsedOptions,
} from './shared.js'

export const REPOS_USAGE = [
  '       eight76 repos add --name <name> [--url <url>] [--provider-key <key>] [--default-branch <branch>] [--json]   Register a repository for runs',
  '       eight76 repos set <repository> --yes [--name <name>] [--url <url|null>] [--provider-key <key|null>] [--default-branch <branch|null>] [--json]   Update a repository; null clears a field',
]

const FIELDS = [
  ['url', 'url'],
  ['provider-key', 'providerKey'],
  ['default-branch', 'defaultBranch'],
] as const

const ADD_OPTIONS = {
  name: { type: 'string' },
  url: { type: 'string' },
  'provider-key': { type: 'string' },
  'default-branch': { type: 'string' },
} as const

const SET_OPTIONS = { ...ADD_OPTIONS, yes: { type: 'boolean' } } as const

function summary(repo: {
  id: string
  name: string
  url?: string | null
  defaultBranch?: string | null
}): string {
  return `${repo.id} ${repo.name}${repo.url ? ` ${repo.url}` : ''}${repo.defaultBranch ? ` (${repo.defaultBranch})` : ''}`
}

export function repositoryUpdateFrom(
  parsed: ParsedOptions
): UpdateRepositoryInput {
  const input: UpdateRepositoryInput = {}
  const name = stringOption(parsed, 'name')
  if (name !== undefined) input.name = name
  for (const [flag, field] of FIELDS) {
    const raw = stringOption(parsed, flag)
    if (raw !== undefined) input[field] = nullableString(raw)
  }
  return input
}

export async function commandRepos(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  if (sub === 'add') {
    return runOperator(context, rest, ADD_OPTIONS, async (api, parsed) => {
      const input: CreateRepositoryInput = {
        name: requireOption(parsed, 'name'),
        ...Object.fromEntries(
          FIELDS.flatMap(([flag, field]) => {
            const raw = stringOption(parsed, flag)
            return raw === undefined ? [] : [[field, raw]]
          })
        ),
      }
      const repo = unwrap(
        context.out,
        await api.projects.delivery.repositories.create(
          api.organizationId,
          input
        )
      )
      if (!repo) return 1
      emit(context.out, parsed, repo, [summary(repo)])
      return 0
    })
  }
  if (sub === 'set') {
    return runOperator(
      context,
      rest,
      SET_OPTIONS,
      async (api, parsed) => {
        const repo = unwrap(
          context.out,
          await api.projects.delivery.repositories.update(
            api.organizationId,
            requirePositional(parsed, 0, 'repository'),
            repositoryUpdateFrom(parsed)
          )
        )
        if (!repo) return 1
        emit(context.out, parsed, repo, [summary(repo)])
        return 0
      },
      (parsed) => {
        const repository = requirePositional(parsed, 0, 'repository')
        const changes = Object.entries(repositoryUpdateFrom(parsed)).map(
          ([field, value]) => `${field} → ${value === null ? 'cleared' : value}`
        )
        if (changes.length === 0)
          throw new OperatorUsageError('give at least one field to change')
        return confirmGuard(
          parsed,
          context.out,
          `repos set ${repository}`,
          changes
        )
      }
    )
  }
  context.out.log(REPOS_USAGE.join('\n'))
  return 2
}
