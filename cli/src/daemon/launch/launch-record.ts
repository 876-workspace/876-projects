import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { z } from 'zod'

import { sweepEnvFiles } from '../../runtimes/env-files.js'

/**
 * What a launch recipe knows about its worker and the Rex block does not show.
 * The process that builds the recipe leaves it here, and the daemon that picks
 * up the block reads it, so that the worker's usage can be found and its
 * telemetry credential revoked. It holds no secret.
 */
const launchRecordSchema = z.object({
  cwd: z.string(),
  harness: z.string(),
  accountRef: z.string().nullable(),
  usageAccount: z.string().nullable(),
  nativeRef: z.string().nullable(),
  /** The worker's tool folders, never its credentials. */
  installEnv: z.record(z.string(), z.string()),
  telemetryCredentialId: z.string().optional(),
})

export type LaunchRecord = z.infer<typeof launchRecordSchema>

/** A record that no daemon took over is dropped after this long. */
const RECORD_MAX_AGE_MS = 7 * 24 * 60 * 60_000

const recordDir = (homeDir: string) => join(homeDir, '.876', 'run', 'launches')

const recordPath = (homeDir: string, executionId: string) =>
  join(recordDir(homeDir), `${encodeURIComponent(executionId)}.json`)

export async function writeLaunchRecord(
  homeDir: string,
  executionId: string,
  record: LaunchRecord
): Promise<void> {
  const dir = recordDir(homeDir)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await sweepEnvFiles(dir, Date.now(), RECORD_MAX_AGE_MS)
  await writeFile(recordPath(homeDir, executionId), JSON.stringify(record), {
    mode: 0o600,
  })
}

/** Null when the launch left none, or one that this version cannot read. */
export async function readLaunchRecord(
  homeDir: string,
  executionId: string
): Promise<LaunchRecord | null> {
  try {
    const text = await readFile(recordPath(homeDir, executionId), 'utf8')
    return launchRecordSchema.parse(JSON.parse(text))
  } catch {
    return null
  }
}

export async function removeLaunchRecord(
  homeDir: string,
  executionId: string
): Promise<void> {
  await rm(recordPath(homeDir, executionId), { force: true }).catch(
    () => undefined
  )
}

/** For a launch that did not start: revokes its credential, drops its record. */
export async function discardLaunchRecord(input: {
  homeDir: string
  executionId: string
  revoke: (credentialId: string) => Promise<unknown>
}): Promise<void> {
  const record = await readLaunchRecord(input.homeDir, input.executionId)
  if (record?.telemetryCredentialId) {
    try {
      await input.revoke(record.telemetryCredentialId)
    } catch {
      // When the API cannot be reached, the credential runs out by itself.
    }
  }
  await removeLaunchRecord(input.homeDir, input.executionId)
}
