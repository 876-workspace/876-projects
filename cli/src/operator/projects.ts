import type { CreateProjectInput } from '@876/projects'
import { projectHealthSchema, projectStatusSchema } from '@876/projects'

import {
  emit,
  enumValue,
  nullableString,
  OperatorUsageError,
  requireOption,
  runOperator,
  stringOption,
  unwrap,
  type OperatorContext,
} from './shared.js'

export const PROJECTS_USAGE = [
  '       eight76 projects create --name <name> [--key <KEY>] [--description <text>] [--lead-user-id <id>] [--status <s>] [--health <h>] [--target-date <unix seconds|ISO date>] [--default-work-item-type-id <id|null>] [--json]   Create a project',
]

const OPTIONS = {
  name: { type: 'string' },
  key: { type: 'string' },
  description: { type: 'string' },
  'lead-user-id': { type: 'string' },
  status: { type: 'string' },
  health: { type: 'string' },
  'target-date': { type: 'string' },
  'default-work-item-type-id': { type: 'string' },
} as const

/** Unix seconds from either seconds or an ISO-8601 date. */
export function parseTargetDate(raw: string): number {
  if (/^\d+$/.test(raw)) return Number(raw)
  const ms = Date.parse(raw)
  if (Number.isNaN(ms))
    throw new OperatorUsageError(
      '--target-date must be Unix seconds or an ISO-8601 date'
    )
  return Math.floor(ms / 1000)
}

export async function commandProjects(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  if (sub !== 'create') {
    context.out.log(PROJECTS_USAGE.join('\n'))
    return 2
  }
  return runOperator(context, rest, OPTIONS, async (api, parsed) => {
    const input: CreateProjectInput = { name: requireOption(parsed, 'name') }
    const key = stringOption(parsed, 'key')
    if (key !== undefined) input.key = key
    const description = stringOption(parsed, 'description')
    if (description !== undefined) input.description = description
    const lead = stringOption(parsed, 'lead-user-id')
    if (lead !== undefined) input.leadUserId = lead
    const status = stringOption(parsed, 'status')
    if (status !== undefined)
      input.status = enumValue('status', status, projectStatusSchema.options)
    const health = stringOption(parsed, 'health')
    if (health !== undefined)
      input.health = enumValue('health', health, projectHealthSchema.options)
    const target = stringOption(parsed, 'target-date')
    if (target !== undefined) input.targetDate = parseTargetDate(target)
    const type = stringOption(parsed, 'default-work-item-type-id')
    if (type !== undefined) input.defaultWorkItemTypeId = nullableString(type)
    const project = unwrap(
      context.out,
      api.userId
        ? await api.projects.projects.create(api.organizationId, input, {
            actorUserId: api.userId,
          })
        : await api.projects.projects.create(api.organizationId, input)
    )
    if (!project) return 1
    emit(context.out, parsed, project, [
      `${project.key ?? project.id} ${project.name} [${project.status}]`,
    ])
    return 0
  })
}
