import type { HostEnvironment } from './env.js'

export type { LaunchHarnessId as HarnessId } from '@876/projects/ai-catalog/seed'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
  type LaunchHarnessId as HarnessId,
} from '@876/projects/ai-catalog/seed'

export function launchHarnessId(harness: string): HarnessId | undefined {
  if (Object.hasOwn(HARNESS_LAUNCH_PROFILES, harness)) return harness as HarnessId
  if (Object.hasOwn(CATALOG_LAUNCH_IDS, harness)) return CATALOG_LAUNCH_IDS[harness]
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
