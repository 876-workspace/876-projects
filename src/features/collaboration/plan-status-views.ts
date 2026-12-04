import { planStatusSchema } from '@876/projects/contracts'

const STATUS_LABELS = {
  draft: 'Draft',
  active: 'Active',
  superseded: 'Superseded',
  completed: 'Completed',
} as const

export const PLAN_STATUS_VIEWS = [
  { value: 'all', label: 'All plans' },
  ...planStatusSchema.options.map((value) => ({
    value,
    label: STATUS_LABELS[value],
  })),
]
