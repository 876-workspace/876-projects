import 'server-only'
import type {
  Result,
  UsageSummary,
  UsageSummaryQuery,
} from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'

import { modelLines, type UsageLine, type WorkUsage } from './work-usage-model'

/** One usage request, turned into what the panel shows. */
export async function loadWorkUsage(
  orgId: string,
  query: UsageSummaryQuery,
  lines: (summary: UsageSummary) => UsageLine[] | Promise<UsageLine[]>
): Promise<Result<WorkUsage>> {
  const result = await projects.delivery.usage.summary(orgId, query)
  if (result.error) return result
  return {
    data: { figures: result.data.total, lines: await lines(result.data) },
    error: null,
  }
}

/** The models that worked on an Issue or for a Goal. */
export const loadModelUsage = (
  orgId: string,
  scope: { issueId: string } | { goalId: string }
) => loadWorkUsage(orgId, { ...scope, groupBy: 'model' }, modelLines)
