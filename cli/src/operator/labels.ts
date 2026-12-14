import {
  booleanValue,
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

export const LABELS_USAGE = [
  '       eight76 labels list [--json]   List issue labels and their IDs',
  '       eight76 labels update <label-id> [--name <name>] [--color <#hex>] [--description <text|null>] [--parent-id <label-group-id|null>] [--is-group true|false] [--json]   Edit an issue label',
  '       eight76 labels delete <label-id> --yes [--json]   Permanently delete an issue label',
  '       eight76 labels create --name <name> [--color <#hex>] [--description <text>] [--parent-id <labelGroupId>] [--is-group true|false] [--json]   Create an issue label',
]

const OPTIONS = {
  name: { type: 'string' },
  color: { type: 'string' },
  description: { type: 'string' },
  'parent-id': { type: 'string' },
  'is-group': { type: 'string' },
} as const

function labelId(parsed: ParsedOptions): string {
  const id = requirePositional(parsed, 0, 'label-id').trim()
  if (!id || parsed.positionals.length !== 1)
    throw new OperatorUsageError('Pass exactly one <label-id>.')
  return id
}

export async function commandLabels(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  if (sub === 'list')
    return runOperator(context, rest, {}, async (api, parsed) => {
      if (parsed.positionals.length)
        throw new OperatorUsageError('labels list does not take a label ID.')
      const labels = unwrap(
        context.out,
        await api.projects.labels.list(api.organizationId)
      )
      if (!labels) return 1
      emit(
        context.out,
        parsed,
        labels,
        labels.data.length
          ? labels.data.map((label) => `${label.id} ${label.name}`)
          : ['No labels found.']
      )
      return 0
    })

  if (sub === 'update')
    return runOperator(context, rest, OPTIONS, async (api, parsed) => {
      const id = labelId(parsed)
      const name = stringOption(parsed, 'name')?.trim()
      const color = stringOption(parsed, 'color')?.trim()
      const description = stringOption(parsed, 'description')
      const parentId = stringOption(parsed, 'parent-id')?.trim()
      const isGroup = stringOption(parsed, 'is-group')
      if (name !== undefined && (!name || name.length > 60))
        throw new OperatorUsageError('--name must contain 1 to 60 characters.')
      if (color === '') throw new OperatorUsageError('--color cannot be empty.')
      if (parentId === '')
        throw new OperatorUsageError(
          '--parent-id cannot be empty; use null to clear it.'
        )
      const input = {
        ...(name !== undefined ? { name } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(description !== undefined
          ? { description: nullableString(description) }
          : {}),
        ...(parentId !== undefined
          ? { parentId: nullableString(parentId) }
          : {}),
        ...(isGroup !== undefined
          ? { isGroup: booleanValue('is-group', isGroup) }
          : {}),
      }
      if (!Object.keys(input).length)
        throw new OperatorUsageError(
          'Provide at least one label field to update.'
        )
      const label = unwrap(
        context.out,
        await api.projects.labels.update(api.organizationId, id, input)
      )
      if (!label) return 1
      emit(context.out, parsed, label, [`${label.id} ${label.name}`])
      return 0
    })

  if (sub === 'delete')
    return runOperator(
      context,
      rest,
      { yes: { type: 'boolean' } },
      async (api, parsed) => {
        const deleted = unwrap(
          context.out,
          await api.projects.labels.delete(api.organizationId, labelId(parsed))
        )
        if (!deleted) return 1
        emit(context.out, parsed, deleted, [`Deleted label ${deleted.id}.`])
        return 0
      },
      (parsed) =>
        confirmGuard(parsed, context.out, 'labels delete', [
          `Permanently delete label ${labelId(parsed)}.`,
        ])
    )

  if (sub !== 'create') {
    context.out.log(LABELS_USAGE.join('\n'))
    return 2
  }
  return runOperator(context, rest, OPTIONS, async (api, parsed) => {
    const color = stringOption(parsed, 'color')
    const description = stringOption(parsed, 'description')
    const parentId = stringOption(parsed, 'parent-id')
    const isGroup = stringOption(parsed, 'is-group')
    const label = unwrap(
      context.out,
      await api.projects.labels.create(api.organizationId, {
        name: requireOption(parsed, 'name'),
        ...(color !== undefined ? { color } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(parentId !== undefined ? { parentId } : {}),
        ...(isGroup !== undefined
          ? { isGroup: booleanValue('is-group', isGroup) }
          : {}),
      })
    )
    if (!label) return 1
    emit(context.out, parsed, label, [`${label.id} ${label.name}`])
    return 0
  })
}
