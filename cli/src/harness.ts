import type { HostEnvironment } from './env.js'

export type { LaunchHarnessId as HarnessId } from '@876/projects/ai-catalog/seed'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESSES,
  type LaunchHarnessId as HarnessId,
} from '@876/projects/ai-catalog/seed'

/** Lower case, with spaces and underscores treated as hyphens. */
export function normalizeHarnessName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
}

/**
 * Every name a launch harness claims: its launch id, catalog key, catalog
 * name and binary names. A name claimed by two harnesses is `ambiguous`.
 */
export function harnessNameClaims(): ReadonlyMap<
  string,
  HarnessId | 'ambiguous'
> {
  const claims = new Map<string, HarnessId | 'ambiguous'>()
  const claim = (name: string, id: HarnessId) => {
    const key = normalizeHarnessName(name)
    if (!key) return
    const existing = claims.get(key)
    if (!existing) claims.set(key, id)
    else if (existing !== id) claims.set(key, 'ambiguous')
  }
  for (const id of Object.keys(HARNESS_LAUNCH_PROFILES) as HarnessId[]) {
    claim(id, id)
    for (const binary of HARNESS_LAUNCH_PROFILES[id].binaries) claim(binary, id)
  }
  for (const [catalogKey, id] of Object.entries(CATALOG_LAUNCH_IDS)) {
    claim(catalogKey, id)
  }
  for (const harness of SEED_HARNESSES) {
    const id = CATALOG_LAUNCH_IDS[harness.key]
    if (id && harness.name) claim(harness.name, id)
  }
  return claims
}

const HARNESS_NAME_CLAIMS = harnessNameClaims()

/**
 * A launch id, catalog key, catalog harness name or binary name, in any case,
 * with spaces, underscores or hyphens. An unknown or shared name is undefined.
 */
export function launchHarnessId(harness: string): HarnessId | undefined {
  const hit = HARNESS_NAME_CLAIMS.get(normalizeHarnessName(harness))
  return hit && hit !== 'ambiguous' ? hit : undefined
}

/** Catalog display name of a launch id, or the id itself. */
export function harnessDisplayName(harness: string): string {
  const id = launchHarnessId(harness) ?? harness
  return (
    SEED_HARNESSES.find((entry) => entry.launchProfile?.id === id)?.name ?? id
  )
}

/** The catalog key of a launch harness id (`claude` is `claude-code`), else the id itself. */
export function catalogHarnessKey(harness: string): string {
  return (
    Object.entries(CATALOG_LAUNCH_IDS).find(([, id]) => id === harness)?.[0] ??
    harness
  )
}

export type HarnessMcpState =
  'registered' | 'broken' | 'missing' | 'unreadable' | 'not-installed'

export interface HarnessDetection {
  id: HarnessId
  displayName: string
  installed: boolean
  /** Evidence: binary paths and config files that were found. */
  evidence: string[]
  /** Config files the adapter understands, whether present or not. */
  configPaths: string[]
  projectsMcp: HarnessMcpState
  detail?: string
}

export interface HarnessAdapter {
  id: HarnessId
  displayName: string
  detect(env: HostEnvironment): Promise<HarnessDetection> | HarnessDetection
}
