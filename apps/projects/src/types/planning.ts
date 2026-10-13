export type CycleStatus = 'upcoming' | 'active' | 'completed'

export type CycleSearchParams = {
  project?: string | string[]
  status?: string | string[]
}

export type MilestoneStatus = 'open' | 'completed' | 'canceled'

export type MilestoneSearchParams = {
  project?: string | string[]
  status?: string | string[]
}
