import type { FindingPatterns } from '@876/projects/reviews'
import {
  listQualityExecutions,
  resolveEnabledTenant,
} from '../delivery/index.js'
import type { ServiceResult } from '../delivery/index.js'
import { providers } from '../../providers/index.js'
import { modelFamilyResolver, parseTimeBound } from './reviews.quality.js'
import * as repository from './reviews.repository.js'

export type FindingPatternFilter = {
  since?: bigint
  minCount?: number
  minBriefs?: number
}

/** Exact text of the pattern suggestion in guidance/reviews.md. */
export const SUGGESTION =
  'This kind of finding ({category}) was confirmed {count} times on {model family} in {briefs} Briefs. Consider adding a rule to its model guidance. Supporting findings: {ids}.'

function suggestionText(pattern: {
  category: string
  modelFamily: string
  count: number
  briefs: number
  findingIds: string[]
}) {
  return SUGGESTION.replace('{category}', pattern.category)
    .replace('{count}', String(pattern.count))
    .replace('{model family}', pattern.modelFamily)
    .replace('{briefs}', String(pattern.briefs))
    .replace('{ids}', pattern.findingIds.join(', '))
}

/** Model guidance is a Cloud capability; a provider error counts as off. */
async function modelGuidanceEnabled(organizationId: string) {
  try {
    return (await providers.runtimeFeatures.getCapabilities(organizationId))
      .modelGuidance
  } catch {
    return false
  }
}

/**
 * Confirmed or probable `implementation` findings that are not dismissed,
 * grouped by (category, model family of the originating Execution). A group
 * is a pattern with at least `minCount` findings across `minBriefs` distinct
 * Briefs. The suggestion is offered only when model guidance is on; nothing
 * is written to guidance.
 */
export async function computeFindingPatterns(
  tenantId: string,
  filter: FindingPatternFilter & { suggest: boolean; readableProjectIds?: string[] }
): Promise<FindingPatterns> {
  const minCount = filter.minCount ?? 3
  const minBriefs = filter.minBriefs ?? 2
  const findings = await repository.listFindings(tenantId)
  const executions = await listQualityExecutions(tenantId, {
    executionIds: [...new Set(findings.map((finding) => finding.executionId))],
    ...(filter.readableProjectIds !== undefined
      ? { projectIds: filter.readableProjectIds }
      : {}),
  })
  const familyOf = modelFamilyResolver(tenantId)
  const byExecution = new Map(executions.map((row) => [row.id, row]))
  const groups = new Map<
    string,
    {
      category: string
      modelFamily: string
      ids: string[]
      briefs: Set<string>
      first: bigint
      last: bigint
    }
  >()
  for (const finding of findings) {
    if (
      finding.cause !== 'implementation' ||
      finding.status === 'dismissed' ||
      (finding.attribution !== 'confirmed' &&
        finding.attribution !== 'probable')
    )
      continue
    if (filter.since !== undefined && finding.createdAt < filter.since) continue
    const execution = byExecution.get(finding.executionId)
    if (!execution) continue
    const modelFamily = await familyOf(execution)
    if (!modelFamily) continue
    const key = JSON.stringify([finding.category, modelFamily])
    let group = groups.get(key)
    if (!group) {
      group = {
        category: finding.category,
        modelFamily,
        ids: [],
        briefs: new Set(),
        first: finding.createdAt,
        last: finding.createdAt,
      }
      groups.set(key, group)
    }
    group.ids.push(finding.id)
    if (finding.briefId) group.briefs.add(finding.briefId)
    if (finding.createdAt < group.first) group.first = finding.createdAt
    if (finding.createdAt > group.last) group.last = finding.createdAt
  }
  const patterns = [...groups.values()]
    .filter((g) => g.ids.length >= minCount && g.briefs.size >= minBriefs)
    .map((g) => {
      const pattern = {
        category: g.category,
        modelFamily: g.modelFamily,
        count: g.ids.length,
        briefs: g.briefs.size,
        findingIds: g.ids,
        firstSeen: Number(g.first),
        lastSeen: Number(g.last),
      }
      return {
        ...pattern,
        suggestion: filter.suggest ? suggestionText(pattern) : null,
      }
    })
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
  return { patterns }
}

export async function findingPatterns(
  organizationId: string,
  query: { since?: string; minCount?: number; minBriefs?: number },
  readableProjectIds?: string[]
): Promise<ServiceResult<FindingPatterns>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const since = parseTimeBound(query.since, 'since')
  if (since.error !== null) return since
  return {
    data: await computeFindingPatterns(tenant.data.id, {
      since: since.data,
      minCount: query.minCount,
      minBriefs: query.minBriefs,
      suggest: await modelGuidanceEnabled(organizationId),
      readableProjectIds,
    }),
    error: null,
  }
}
