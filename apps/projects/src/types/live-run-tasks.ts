import type { RunTaskList } from '@876/projects/contracts'

export type LiveRunTasks = RunTaskList & {
  checklist: {
    source: 'native' | 'agent' | 'unknown'
    syncStatus: 'pending' | 'synced' | 'degraded' | 'unavailable'
    lastUpdatedAt: number | null
  }
}
