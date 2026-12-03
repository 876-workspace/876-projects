import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Return a masked address only when it has a valid local part and domain. */
export function maskEmail(email: string): string | undefined {
  const match = /^([^\s@]+)@([^\s@]+)$/.exec(email.trim())
  return match
    ? `${Array.from(match[1]!).slice(0, 2).join('')}…@${match[2]}`
    : undefined
}

export async function readAccountProfile(
  harness: string,
  configDir: string
): Promise<{ email?: string; planLabel?: string }> {
  // Codex exposes identity only in tokens; its history reader does not retain
  // plan_type. Google account metadata has an active address but no plan.
  const files =
    harness === 'claude'
      ? [
          join(configDir, '.claude.json'),
          ...(basename(configDir) === '.claude'
            ? [join(dirname(configDir), '.claude.json')]
            : []),
        ]
      : harness === 'agy'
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
      const email = harness === 'claude' ? account.emailAddress : account.active
      const plan = harness === 'claude' ? account.subscriptionType : undefined
      return {
        ...(typeof email === 'string' && maskEmail(email) ? { email } : {}),
        ...(typeof plan === 'string' && /^[\w .+\-]{1,80}$/.test(plan)
          ? { planLabel: plan }
          : {}),
      }
    } catch {
      /* Missing or malformed optional metadata. */
    }
  }
  return {}
}
