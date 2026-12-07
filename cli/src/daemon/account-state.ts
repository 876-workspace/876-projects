import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  isDetectedPlanSource,
  isKnownPlanLabel,
  type DetectedPlan,
} from './plan-label.js'

/** What the daemon remembers about accounts between runs; holds no secrets. */
export type AccountState = {
  /** True while names this machine sent may still be stored on the server. */
  namesSent: boolean
  /** Random Codex account references keyed by resolved config directory. */
  codexRefs: Record<string, string>
  /** Normalized plan labels observed by usage readers, keyed by accountRef. */
  detectedPlans?: Record<string, DetectedPlan>
}

const CODEX_REF_RE = /^codexref_[0-9a-f]{16}$/

export function accountStatePath(homeDir: string): string {
  return join(homeDir, '.876', 'account-state.json')
}

export async function readAccountState(homeDir: string): Promise<AccountState> {
  try {
    const raw = JSON.parse(await readFile(accountStatePath(homeDir), 'utf8'))
    const codexRefs: Record<string, string> = {}
    for (const [dir, ref] of Object.entries(raw?.codexRefs ?? {}))
      if (typeof ref === 'string' && CODEX_REF_RE.test(ref))
        codexRefs[dir] = ref
    const detectedPlans: Record<string, DetectedPlan> = {}
    for (const [accountRef, entry] of Object.entries(raw?.detectedPlans ?? {})) {
      if (
        entry &&
        typeof entry === 'object' &&
        !Array.isArray(entry) &&
        isKnownPlanLabel((entry as Record<string, unknown>).label) &&
        isDetectedPlanSource((entry as Record<string, unknown>).source)
      ) {
        const record = entry as Record<string, unknown>
        detectedPlans[accountRef] = {
          label: record.label as string,
          source: record.source as DetectedPlan['source'],
        }
      }
    }
    return {
      namesSent: raw?.namesSent === true,
      codexRefs,
      ...(Object.keys(detectedPlans).length > 0 ? { detectedPlans } : {}),
    }
  } catch {
    return { namesSent: false, codexRefs: {} }
  }
}

export async function writeAccountState(
  homeDir: string,
  state: AccountState
): Promise<void> {
  const file = accountStatePath(homeDir)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify(state), { mode: 0o600 })
  await rename(tmp, file)
  await chmod(file, 0o600)
}

/** The stable reference for a Codex config directory, created on first sight. */
export async function codexAccountReference(
  homeDir: string,
  resolvedDir: string
): Promise<string> {
  const state = await readAccountState(homeDir)
  const existing = state.codexRefs[resolvedDir]
  if (existing) return existing
  const ref = `codexref_${randomBytes(8).toString('hex')}`
  await writeAccountState(homeDir, {
    ...state,
    codexRefs: { ...state.codexRefs, [resolvedDir]: ref },
  })
  return ref
}

export async function setNamesSent(
  homeDir: string,
  namesSent: boolean
): Promise<void> {
  const state = await readAccountState(homeDir)
  if (state.namesSent === namesSent) return
  await writeAccountState(homeDir, { ...state, namesSent })
}

/**
 * Persists normalized detected plan labels keyed by accountRef.
 * Returns true when at least one account's label or source changed.
 */
export async function mergeDetectedPlans(
  homeDir: string,
  updates: Record<string, DetectedPlan>
): Promise<boolean> {
  const validEntries = Object.entries(updates).filter(
    ([, plan]) => isKnownPlanLabel(plan.label) && isDetectedPlanSource(plan.source)
  )
  if (validEntries.length === 0) return false
  const state = await readAccountState(homeDir)
  const existing = state.detectedPlans ?? {}
  let changed = false
  const next: Record<string, DetectedPlan> = { ...existing }
  for (const [accountRef, plan] of validEntries) {
    const current = existing[accountRef]
    if (!current || current.label !== plan.label || current.source !== plan.source) {
      next[accountRef] = { label: plan.label, source: plan.source }
      changed = true
    }
  }
  if (!changed) return false
  await writeAccountState(homeDir, { ...state, detectedPlans: next })
  return true
}
