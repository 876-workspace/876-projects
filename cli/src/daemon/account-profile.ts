import { open, readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import { normalizeClaudePlan } from './plan-label.js'
import { readCodexRollout } from './usage-readers.js'

const CODEX_ROLLOUT_TAIL_BYTES = 256 * 1024
const CODEX_ROLLOUT_FILES_SCANNED = 5

/** Return a masked address only when it has a valid local part and domain. */
export function maskEmail(email: string): string | undefined {
  const match = /^([^\s@]+)@([^\s@]+)$/.exec(email.trim())
  return match
    ? `${Array.from(match[1]!).slice(0, 2).join('')}…@${match[2]}`
    : undefined
}

async function collectJsonlFiles(dir: string, out: string[], depth = 0): Promise<void> {
  if (depth > 4) return
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectJsonlFiles(full, out, depth + 1)
    } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      out.push(full)
    }
  }
}

async function readFileTail(filePath: string, limitBytes: number): Promise<string> {
  const handle = await open(filePath, 'r')
  try {
    const { size } = await handle.stat()
    const offset = Math.max(0, size - limitBytes)
    const length = size - offset
    if (length <= 0) return ''
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, offset)
    const text = buffer.toString('utf8', 0, bytesRead)
    if (offset > 0) {
      const nl = text.indexOf('\n')
      return nl === -1 ? '' : text.slice(nl + 1)
    }
    return text
  } finally {
    await handle.close()
  }
}

/**
 * Reads the normalized Codex plan from the newest rollout file under
 * `<configDir>/sessions/`. Never opens `auth.json` or any token file.
 */
export async function readLatestCodexRolloutPlan(
  configDir: string
): Promise<string | null> {
  const files: string[] = []
  await collectJsonlFiles(join(configDir, 'sessions'), files)
  if (files.length === 0) return null
  const sized = await Promise.all(
    files.map(async (file) => {
      const info = await stat(file).catch(() => null)
      return info?.isFile() ? { file, mtimeMs: info.mtimeMs } : null
    })
  )
  const newest = sized
    .filter((entry): entry is { file: string; mtimeMs: number } => entry !== null)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, CODEX_ROLLOUT_FILES_SCANNED)
  for (const { file } of newest) {
    try {
      const text = await readFileTail(file, CODEX_ROLLOUT_TAIL_BYTES)
      if (!text) continue
      const parsed = readCodexRollout(text, {
        sessionId: 'profile',
        machineId: 'local',
        accountRef: 'codex',
        fingerprint: 'profile',
      })
      if (parsed.planType) return parsed.planType
    } catch {
      /* Missing or unreadable session file. */
    }
  }
  return null
}

export async function readAccountProfile(
  harness: string,
  configDir: string,
  options: { includeEmail?: boolean } = {}
): Promise<{ email?: string; planLabel?: string }> {
  const includeEmail = options.includeEmail ?? true
  // Never open `.credentials.json`, `auth.json` or OAuth token files (D01).
  // Claude exposes non-secret plan metadata in `.claude.json`; Google account
  // metadata has an active address (only read when includeEmail is true) and
  // no plan. Codex plans come from `rate_limits.plan_type` in rollout/usage data.
  const files =
    harness === 'claude'
      ? [
          join(configDir, '.claude.json'),
          ...(basename(configDir) === '.claude'
            ? [join(dirname(configDir), '.claude.json')]
            : []),
        ]
      : harness === 'agy' && includeEmail
        ? [join(configDir, 'google_accounts.json')]
        : []
  for (const file of files) {
    try {
      const value: unknown = JSON.parse(await readFile(file, 'utf8'))
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue
      const record = value as Record<string, unknown>
      const account =
        harness === 'claude' &&
        record.oauthAccount &&
        typeof record.oauthAccount === 'object'
          ? (record.oauthAccount as Record<string, unknown>)
          : record
      const email =
        includeEmail
          ? harness === 'claude'
            ? account.emailAddress
            : account.active
          : undefined
      const planLabel =
        harness === 'claude'
          ? normalizeClaudePlan({
              organizationType: account.organizationType,
              rateLimitTier: account.organizationRateLimitTier,
            })
          : null
      return {
        ...(typeof email === 'string' && maskEmail(email) ? { email } : {}),
        ...(planLabel ? { planLabel } : {}),
      }
    } catch {
      /* Missing or malformed optional metadata. */
    }
  }
  return {}
}
