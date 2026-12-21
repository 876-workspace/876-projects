import {
  ANTIGRAVITY_CLAUDE_EFFORTS,
  CLAUDE_CODE_STANDARD_DEFAULT_EFFORT,
  CLAUDE_CODE_STANDARD_EFFORTS,
  compareClaudeVersions,
  parseClaudeModelKey,
} from '@876/projects/ai-catalog/seed'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './ai-catalog.repository.js'

const CLAUDE_CODE = 'claude-code'
const ANTIGRAVITY = 'antigravity'

export type BoundHarnessModel = {
  harnessKey: string
  modelKey: string
  rawModelIdentifier: string
  optionDescriptors: unknown
}

export type PlannedClaudeBinding = {
  harnessKey: typeof CLAUDE_CODE | typeof ANTIGRAVITY
  modelKey: string
  rawModelIdentifier: string
  optionDescriptors: unknown[]
  impliedOptions?: Record<string, string>
}

export type ClaudeBindingSummary = {
  created: { harnessKey: string; rawModelIdentifier: string }[]
}

function newest<T extends { version: number[] }>(rows: T[]): T | undefined {
  return rows.reduce<T | undefined>(
    (best, row) =>
      !best || compareClaudeVersions(row.version, best.version) > 0
        ? row
        : best,
    undefined
  )
}

function effortDescriptors(bound: BoundHarnessModel | undefined): unknown[] {
  if (Array.isArray(bound?.optionDescriptors) && bound.optionDescriptors.length)
    return bound.optionDescriptors
  return [
    {
      semanticKey: 'reasoning.effort',
      rawKey: 'effort',
      label: 'Effort',
      type: 'select',
      options: [...CLAUDE_CODE_STANDARD_EFFORTS],
      defaultValue: CLAUDE_CODE_STANDARD_DEFAULT_EFFORT,
    },
  ]
}

/**
 * Bindings a Claude release needs. A catalog model becomes a binding when it
 * is newer than every model of its family already bound to the harness, so
 * old catalog entries are never bound and a retired binding stays retired.
 * Claude Code takes every family. Antigravity takes only the families it
 * already offers, one binding per effort, because the effort is part of its
 * raw model id. A new binding copies the efforts of the family's newest bound
 * model, or the standard efforts when the family has none.
 */
export function planClaudeBindings(input: {
  modelKeys: readonly string[]
  bindings: readonly BoundHarnessModel[]
}): PlannedClaudeBinding[] {
  const candidates = input.modelKeys.flatMap((modelKey) => {
    const parsed = parseClaudeModelKey(modelKey)
    return parsed ? [{ modelKey, ...parsed }] : []
  })
  const planned: PlannedClaudeBinding[] = []
  const families = [...new Set(candidates.map((model) => model.family))]
  for (const harnessKey of [CLAUDE_CODE, ANTIGRAVITY] as const) {
    const bound = input.bindings
      .filter((binding) => binding.harnessKey === harnessKey)
      .flatMap((binding) => {
        const parsed = parseClaudeModelKey(binding.modelKey)
        return parsed ? [{ binding, ...parsed }] : []
      })
    for (const family of families) {
      const inFamily = bound.filter((row) => row.family === family)
      if (harnessKey === ANTIGRAVITY && !inFamily.length) continue
      const latest = newest(inFamily)
      const newer = candidates.filter(
        (model) =>
          model.family === family &&
          (!latest || compareClaudeVersions(model.version, latest.version) > 0)
      )
      // A family with nothing bound yet starts at its newest model only.
      const toBind = latest || !newer.length ? newer : [newest(newer)!]
      for (const fresh of toBind) {
        if (harnessKey === CLAUDE_CODE) {
          planned.push({
            harnessKey,
            modelKey: fresh.modelKey,
            rawModelIdentifier: fresh.modelKey,
            optionDescriptors: effortDescriptors(latest?.binding),
          })
          continue
        }
        const efforts = [
          ...new Set(
            inFamily
              .filter(
                (row) => row.binding.modelKey === latest!.binding.modelKey
              )
              .map((row) =>
                row.binding.rawModelIdentifier.slice(
                  row.binding.modelKey.length + 1
                )
              )
          ),
        ]
        for (const effort of efforts.length
          ? efforts
          : ANTIGRAVITY_CLAUDE_EFFORTS) {
          planned.push({
            harnessKey,
            modelKey: fresh.modelKey,
            rawModelIdentifier: `${fresh.modelKey}-${effort}`,
            optionDescriptors: [],
            impliedOptions: { effort },
          })
        }
      }
    }
  }
  return planned
}

/**
 * Binds Claude models a sync added to Claude Code and Antigravity, so a new
 * release is launchable without a code change. Family aliases such as
 * `sonnet` resolve to the newest bound version, so they follow the binding.
 */
export async function bindNewClaudeModels(): Promise<ClaudeBindingSummary> {
  const [modelKeys, bindings] = await Promise.all([
    repository.listActiveClaudeModelKeys(),
    repository.listHarnessModelBindings([CLAUDE_CODE, ANTIGRAVITY]),
  ])
  const now = toDbUnixSeconds(nowUnixSeconds()) as bigint
  const created: ClaudeBindingSummary['created'] = []
  for (const binding of planClaudeBindings({ modelKeys, bindings })) {
    await repository.upsertHarnessModelBinding({
      id: generateId('aiHarnessModel'),
      harnessKey: binding.harnessKey,
      modelKey: binding.modelKey,
      routeKey: 'native',
      rawModelIdentifier: binding.rawModelIdentifier,
      displayName: null,
      status: 'active',
      optionDescriptors: binding.optionDescriptors,
      ...(binding.impliedOptions
        ? { impliedOptions: binding.impliedOptions }
        : {}),
      sourceKey: binding.harnessKey === ANTIGRAVITY ? 'google' : 'anthropic',
      lastVerifiedAt: null,
      updatedAt: now,
      createdAt: now,
    })
    created.push({
      harnessKey: binding.harnessKey,
      rawModelIdentifier: binding.rawModelIdentifier,
    })
  }
  return { created }
}
