import {
  booleanValue,
  emit,
  requireOption,
  runOperator,
  stringOption,
  unwrap,
  type OperatorContext,
} from './shared.js'

export const LABELS_USAGE = [
  '       eight76 labels create --name <name> [--color <#hex>] [--description <text>] [--parent-id <labelGroupId>] [--is-group true|false] [--json]   Create an issue label',
]

const OPTIONS = {
  name: { type: 'string' },
  color: { type: 'string' },
  description: { type: 'string' },
  'parent-id': { type: 'string' },
  'is-group': { type: 'string' },
} as const

export async function commandLabels(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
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
