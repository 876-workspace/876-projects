import { listIssueRecords } from '../../statistics/datasets/issues.js'
import { done, type ReportExecutor } from './types.js'

const DAY_SECONDS = 86_400
const BUCKETS = [
  { label: '0 to 7 days', maxDays: 7 },
  { label: '8 to 30 days', maxDays: 30 },
  { label: '31 to 90 days', maxDays: 90 },
  { label: '91 to 180 days', maxDays: 180 },
  { label: 'Over 180 days', maxDays: Number.POSITIVE_INFINITY },
] as const

export const issueAgingExecutor: ReportExecutor = async (context) => {
  const records = await listIssueRecords(context, 'open')
  const counts = BUCKETS.map(() => 0)
  for (const record of records) {
    const days = Math.floor((context.now - record.createdAt) / DAY_SECONDS)
    const index = BUCKETS.findIndex((bucket) => days <= bucket.maxDays)
    counts[index] = counts[index]! + 1
  }
  return done({
    rows: BUCKETS.map((bucket, index) => ({
      bucket: bucket.label,
      'bucket-order': index,
      issues: counts[index]!,
    })),
  })
}
