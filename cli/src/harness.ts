import type { HostEnvironment } from './env.js'

export type { LaunchHarnessId as HarnessId } from '@876/projects/ai-catalog/seed'
import {
  SEED_HARNESSES,
  launchHarnessId,
  type LaunchHarnessId as HarnessId,
} from '@876/projects/ai-catalog/seed'

/** Catalog display name of a launch id, or the id itself. */
export function harnessDisplayName(harness: string): string {
  const id = launchHarnessId(harness) ?? harness
  return (
    SEED_HARNESSES.find((entry) => entry.launchProfile?.id === id)?.name ?? id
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
