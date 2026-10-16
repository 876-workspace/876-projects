import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Launcher-issued pending attach claims, keyed by harness pid. The launcher
 * writes one at spawn so workers on cleared-env harnesses (Muse) can still
 * self-attach: the guard reports its own pid, the broker walks up to the
 * harness, and the pending file supplies the execution proof. Files are
 * owner-only and consumed on first use.
 */
export type PendingAttachClaim = {
  executionId: string
  delegationToken: string
  writtenAt: number
}

const PENDING_TTL_SECONDS = 3600

function pendingDir(dataDir: string): string {
  return join(dataDir, 'pending-attach')
}

function isClaim(value: unknown): value is PendingAttachClaim {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record['executionId'] === 'string' &&
    record['executionId'].length > 0 &&
    typeof record['delegationToken'] === 'string' &&
    record['delegationToken'].length > 0 &&
    typeof record['writtenAt'] === 'number'
  )
}

export async function writePendingAttach(
  dataDir: string,
  pid: number,
  claim: PendingAttachClaim
): Promise<void> {
  if (!Number.isSafeInteger(pid) || pid <= 1) return
  const dir = pendingDir(dataDir)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await writeFile(join(dir, `${pid}.json`), JSON.stringify(claim), {
    encoding: 'utf8',
    mode: 0o600,
  })
}

export async function readPendingAttach(
  dataDir: string,
  pid: number
): Promise<PendingAttachClaim | null> {
  try {
    const raw = await readFile(join(pendingDir(dataDir), `${pid}.json`), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    return isClaim(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** Read and delete a claim; gone files read as null. */
export async function consumePendingAttach(
  dataDir: string,
  pid: number
): Promise<PendingAttachClaim | null> {
  const claim = await readPendingAttach(dataDir, pid)
  if (!claim) return null
  await unlink(join(pendingDir(dataDir), `${pid}.json`).toString()).catch(
    () => {}
  )
  return claim
}

/**
 * Drop claims for dead pids or past the TTL. Runs at broker startup and
 * after each attach so crashed launchers leave nothing behind.
 */
export async function sweepPendingAttach(
  dataDir: string,
  now: number = Math.floor(Date.now() / 1000),
  isAlive: (pid: number) => boolean = (pid) => {
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }
): Promise<{ swept: number }> {
  let entries: string[] = []
  try {
    entries = await readdir(pendingDir(dataDir))
  } catch {
    return { swept: 0 }
  }
  let swept = 0
  for (const entry of entries) {
    const match = /^(\d+)\.json$/.exec(entry)
    const path = join(pendingDir(dataDir), entry)
    if (!match) {
      await unlink(path).catch(() => {})
      swept += 1
      continue
    }
    const pid = Number(match[1])
    const claim = await readPendingAttach(dataDir, pid)
    if (
      !claim ||
      !isAlive(pid) ||
      now - claim.writtenAt > PENDING_TTL_SECONDS
    ) {
      await unlink(path).catch(() => {})
      swept += 1
    }
  }
  return { swept }
}
