export type CycleStatus = 'upcoming' | 'active' | 'completed'

export type CycleSearchParams = {
  project?: string | string[]
  status?: string | string[]
}

export type GoalStatus = 'open' | 'completed' | 'canceled'

export type GoalSearchParams = {
  project?: string | string[]
  status?: string | string[]
}
