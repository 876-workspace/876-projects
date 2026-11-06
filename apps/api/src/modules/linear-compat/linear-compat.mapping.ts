import { badInput, unsupported } from './linear-compat.errors.js'

/** Linear priority 0-4 = none/urgent/high/medium/low (entity-mapping.md). */
const PRIORITY_NAMES = ['none', 'urgent', 'high', 'medium', 'low'] as const

export function priorityToName(value: number): string {
  const name = PRIORITY_NAMES[value]
  if (!Number.isInteger(value) || name === undefined)
    throw badInput(`Invalid priority ${value}; expected an integer from 0 to 4.`)
  return name
}

export function priorityToNumber(name: string): number {
  const index = PRIORITY_NAMES.indexOf(name as (typeof PRIORITY_NAMES)[number])
  if (index < 0) throw badInput(`Unknown native priority "${name}".`)
  return index
}

/** Native priority names whose Linear number is <= max (Linear compares numerically, so 0/none is included). */
export function prioritiesLte(max: number): string[] {
  if (!Number.isInteger(max) || max < 0 || max > 4)
    throw badInput(`Invalid priority bound ${max}; expected an integer from 0 to 4.`)
  return PRIORITY_NAMES.slice(0, max + 1) as unknown as string[]
}

const STATE_TYPES = new Set([
  'backlog',
  'unstarted',
  'started',
  'completed',
  'canceled',
])

/** 876 workflow categories equal Linear state types; triage has no native category. */
export function stateTypeFromCategory(category: string): string {
  if (STATE_TYPES.has(category)) return category
  throw unsupported(`workflow category "${category}" has no Linear state type.`, [
    'type',
  ])
}

export function toDateTime(unixSeconds: number | null | undefined): string | null {
  if (unixSeconds === null || unixSeconds === undefined) return null
  return new Date(unixSeconds * 1000).toISOString()
}

export function requiredDateTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString()
}
