import type { LimitConfidence, LimitState } from '@876/projects/usage-ledger'
import type { LimitInput } from './usage-readers.js'

/** Single usage window emitted by a T3 Code instance or connector. */
export type T3UsageWindow = {
  t3InstanceId: string
  harnessKey: string
  bucket: string
  windowKind: string
  windowMinutes?: number | null
  scope?: string
  rawId?: string | null
  scopeModel?: string | null
  unit?: string | null
  used?: number | null
  limit?: number | null
  usedPercent?: number | null
  state?: LimitState
  confidence?: LimitConfidence
  resetsAt?: number | null
  observedAt: number
}

/** Narrow source seam for reading live quota windows from a T3 runtime. */
export interface T3UsageWindowSource {
  readWindows(input: {
    t3InstanceId: string
    harnessKey: string
    signal?: AbortSignal
  }): Promise<readonly T3UsageWindow[]>
}

function resolveWindowState(window: T3UsageWindow): LimitState {
  if (window.state) return window.state
  const resetsAt = window.resetsAt ?? null
  const active = resetsAt === null || resetsAt > window.observedAt
  if (
    window.usedPercent !== undefined &&
    window.usedPercent !== null &&
    window.usedPercent >= 100 &&
    active
  ) {
    return 'exhausted'
  }
  if (
    window.limit !== undefined &&
    window.limit !== null &&
    window.limit > 0 &&
    window.used !== undefined &&
    window.used !== null &&
    window.used >= window.limit &&
    active
  ) {
    return 'exhausted'
  }
  return 'available'
}

/** Maps T3-sourced quota windows onto a canonical `accountRef` with `provenance: 't3'`. */
export async function readT3UsageWindows(
  source: T3UsageWindowSource,
  input: {
    machineId: string
    accountRef: string
    harnessKey: string
    t3InstanceId: string
    confidence?: LimitConfidence
    signal?: AbortSignal
  }
): Promise<LimitInput[]> {
  const windows = await source.readWindows({
    t3InstanceId: input.t3InstanceId,
    harnessKey: input.harnessKey,
    ...(input.signal ? { signal: input.signal } : {}),
  })
  return windows.map((window) => {
    const used = window.used ?? null
    const limit = window.limit ?? null
    const usedPercent =
      window.usedPercent !== undefined
        ? window.usedPercent
        : used !== null && limit !== null && limit > 0
          ? Math.min(100, Math.max(0, Math.round((used / limit) * 100)))
          : null
    return {
      observedOnMachineId: input.machineId,
      harnessKey: window.harnessKey || input.harnessKey,
      accountRef: input.accountRef,
      bucket: window.bucket,
      windowKind: window.windowKind,
      windowMinutes: window.windowMinutes ?? null,
      scope: window.scope ?? 'account',
      rawId: window.rawId ?? null,
      scopeModel: window.scopeModel ?? null,
      unit: window.unit ?? null,
      used,
      limit,
      usedPercent,
      state: resolveWindowState(window),
      provenance: 't3',
      confidence: window.confidence ?? input.confidence ?? 'high',
      resetsAt: window.resetsAt ?? null,
      observedAt: window.observedAt,
    }
  })
}
