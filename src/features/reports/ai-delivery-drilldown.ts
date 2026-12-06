import type { AiDeliveryUsageRow } from '@876/projects'

import type {
  AiDeliveryBreakdown,
  AiDeliveryReportQuery,
} from '@/types/reporting'
import {
  costBasisLabel,
  formatUsd,
} from '@/features/delivery/components/timeline/timeline-model'

export const AI_DELIVERY_BREAKDOWNS: ReadonlyArray<{
  key: AiDeliveryBreakdown
  label: string
  columnHeader: string
}> = [
  { key: 'developer', label: 'Developer', columnHeader: 'Developer' },
  { key: 'family', label: 'Family', columnHeader: 'Family' },
  { key: 'model', label: 'Model', columnHeader: 'Model' },
  { key: 'effort', label: 'Effort', columnHeader: 'Effort' },
  {
    key: 'model-effort',
    label: 'Model and effort',
    columnHeader: 'Model and effort',
  },
  { key: 'harness', label: 'Harness', columnHeader: 'Harness' },
  { key: 'provider', label: 'Provider', columnHeader: 'Provider' },
]

export type AiDeliveryDrillState = {
  breakdown: AiDeliveryBreakdown
  developer?: string
  family?: string
  model?: string
  effort?: string
}

export type DrillBreadcrumbItem = {
  key: string
  label: string
  href: string | null
}

export type DrillBreadcrumbNames = {
  developerName?: string | null
  familyPath?: ReadonlyArray<{
    key: string
    name: string
    hasChildren?: boolean
  }>
  modelName?: string | null
}

export function resolveInitialBreakdown(
  requested: AiDeliveryBreakdown | undefined,
  filters: Pick<AiDeliveryDrillState, 'developer' | 'family' | 'model'>,
  familyHasChildren?: boolean
): AiDeliveryBreakdown {
  if (requested) {
    if (requested === 'family' && filters.family && familyHasChildren === false) {
      return 'model'
    }
    return requested
  }
  if (filters.model) return 'effort'
  if (filters.family) return familyHasChildren ? 'family' : 'model'
  if (filters.developer) return 'family'
  return 'developer'
}

export function switchBreakdownState(
  current: AiDeliveryDrillState,
  next: AiDeliveryBreakdown
): AiDeliveryDrillState {
  switch (next) {
    case 'developer':
      return { breakdown: 'developer' }
    case 'family':
      return {
        breakdown: 'family',
        ...(current.developer ? { developer: current.developer } : {}),
      }
    case 'model':
      return {
        breakdown: 'model',
        ...(current.developer ? { developer: current.developer } : {}),
        ...(current.family ? { family: current.family } : {}),
      }
    case 'effort':
    case 'model-effort':
    case 'harness':
    case 'provider':
      return {
        breakdown: next,
        ...(current.developer ? { developer: current.developer } : {}),
        ...(current.family ? { family: current.family } : {}),
        ...(current.model ? { model: current.model } : {}),
      }
  }
}

export function drillDownRowState(
  current: AiDeliveryDrillState,
  rowKey: string,
  options: { familyHasChildren?: boolean } = {}
): AiDeliveryDrillState | null {
  if (!rowKey || rowKey === 'unknown') return null
  if (current.breakdown === 'developer') {
    return {
      breakdown: 'family',
      developer: rowKey,
    }
  }
  if (current.breakdown === 'family') {
    return {
      breakdown: options.familyHasChildren ? 'family' : 'model',
      ...(current.developer ? { developer: current.developer } : {}),
      family: rowKey,
    }
  }
  if (current.breakdown === 'model') {
    return {
      breakdown: 'effort',
      ...(current.developer ? { developer: current.developer } : {}),
      ...(current.family ? { family: current.family } : {}),
      model: rowKey,
    }
  }
  return null
}

export function buildAiDeliveryHref(
  period: Pick<AiDeliveryReportQuery, 'from' | 'to' | 'projectId'>,
  state: AiDeliveryDrillState
): string {
  const params = new URLSearchParams({
    from: String(period.from),
    to: String(period.to),
  })
  if (period.projectId) params.set('projectId', period.projectId)
  if (state.breakdown !== 'developer') params.set('breakdown', state.breakdown)
  if (state.developer) params.set('developer', state.developer)
  if (state.family) params.set('family', state.family)
  if (state.model) params.set('model', state.model)
  if (state.effort) params.set('effort', state.effort)
  return `/reports/ai-delivery?${params}`
}

export function buildDrillBreadcrumbs(
  period: Pick<AiDeliveryReportQuery, 'from' | 'to' | 'projectId'>,
  state: AiDeliveryDrillState,
  names: DrillBreadcrumbNames = {}
): DrillBreadcrumbItem[] {
  const items: Array<{ key: string; label: string; state: AiDeliveryDrillState }> =
    [
      {
        key: 'all-developers',
        label: 'All developers',
        state: { breakdown: 'developer' },
      },
    ]

  if (state.developer) {
    items.push({
      key: `developer:${state.developer}`,
      label: names.developerName?.trim() || state.developer,
      state: { breakdown: 'family', developer: state.developer },
    })
  }

  const familyPath =
    names.familyPath && names.familyPath.length > 0
      ? names.familyPath
      : state.family
        ? [{ key: state.family, name: state.family, hasChildren: false }]
        : []

  for (let i = 0; i < familyPath.length; i += 1) {
    const node = familyPath[i]!
    const hasChildren =
      node.hasChildren !== undefined
        ? node.hasChildren
        : i < familyPath.length - 1
    items.push({
      key: `family:${node.key}`,
      label: node.name,
      state: {
        breakdown: hasChildren ? 'family' : 'model',
        ...(state.developer ? { developer: state.developer } : {}),
        family: node.key,
      },
    })
  }

  if (state.model) {
    items.push({
      key: `model:${state.model}`,
      label: names.modelName?.trim() || state.model,
      state: {
        breakdown: 'effort',
        ...(state.developer ? { developer: state.developer } : {}),
        ...(state.family ? { family: state.family } : {}),
        model: state.model,
      },
    })
  }

  return items.map((item, index) => ({
    key: item.key,
    label: item.label,
    href:
      index === items.length - 1
        ? null
        : buildAiDeliveryHref(period, item.state),
  }))
}

export function totalRowTokens(
  row: Pick<
    AiDeliveryUsageRow,
    'inputTokens' | 'outputTokens' | 'reasoningTokens'
  >
): number {
  return row.inputTokens + row.outputTokens + row.reasoningTokens
}

export type FormattedRowCost = {
  primary: string
  basisLabel: string
  unpricedNote: string | null
  isUnknown: boolean
}

export function formatUsageRowCost(
  row: Pick<AiDeliveryUsageRow, 'cost' | 'costBasis' | 'unpricedExecutions'>
): FormattedRowCost {
  const numericCost = row.cost === null ? null : Number(row.cost)
  const isUnknown =
    row.costBasis === 'unknown' ||
    numericCost === null ||
    !Number.isFinite(numericCost)
  const basisLabel = costBasisLabel(row.costBasis)
  const primary = isUnknown
    ? 'Unknown'
    : (formatUsd(numericCost, 'USD') ?? 'Unknown')
  const unpricedNote =
    row.unpricedExecutions > 0
      ? `excludes ${row.unpricedExecutions} unpriced`
      : null
  return {
    primary,
    basisLabel,
    unpricedNote,
    isUnknown,
  }
}

export function formatUsageDuration(averageDurationMs: number | null): string {
  if (averageDurationMs === null || !Number.isFinite(averageDurationMs)) {
    return '—'
  }
  const roundedMs = Math.max(0, Math.round(averageDurationMs))
  if (roundedMs < 1_000) return `${roundedMs} ms`
  const totalSeconds = roundedMs / 1_000
  if (totalSeconds < 60) return `${Number(totalSeconds.toFixed(1))}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = Math.round(totalSeconds % 60)
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
}

export function splitModelEffort(
  key: string,
  label: string
): {
  modelKey: string | null
  modelLabel: string
  effort: string | null
} {
  const keyParts = key.split(' · ')
  const labelParts = label.split(' · ')
  if (keyParts.length < 2) {
    return {
      modelKey: key === 'unknown' ? null : key,
      modelLabel: label,
      effort: null,
    }
  }
  const rawModelKey = keyParts[0]!.trim()
  const rawModelLabel = (labelParts[0] ?? rawModelKey).trim()
  const rawEffort = (labelParts.slice(1).join(' · ') || keyParts.slice(1).join(' · ')).trim()
  return {
    modelKey:
      rawModelKey === '' || rawModelKey === 'unknown' ? null : rawModelKey,
    modelLabel: rawModelLabel || 'Unknown',
    effort: rawEffort === '' || rawEffort === 'unknown' ? null : rawEffort,
  }
}
