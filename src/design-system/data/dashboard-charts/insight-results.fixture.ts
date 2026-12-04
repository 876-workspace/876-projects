import { dailyActiveUsers, unavailable } from './metric-results.fixture'

export const insightResult = dailyActiveUsers
export const insightUnavailable = unavailable
export const insightSegments = [
  { key: 'done', label: 'Done', value: 52, tone: 'positive' as const },
  { key: 'active', label: 'Active', value: 32, tone: 'info' as const },
  { key: 'blocked', label: 'Blocked', value: 0, tone: 'warning' as const },
]
