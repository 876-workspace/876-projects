/**
 * Strips code blocks and blockquotes before scanning for {TEAM}-NEW.
 */
function stripCodeAndQuotes(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/^>.*$/gm, ' ')
}

const TEAM_NEW_PATTERN = /\b([A-Za-z0-9_-]+)-NEW\b/gi

/**
 * Extracts unique Team keys from {TEAM}-NEW patterns in untrusted PR body text.
 * Matching is case-insensitive, returned uppercase.
 */
export function extractTeamNewKeys(body: string | null | undefined): string[] {
  if (!body) return []
  const sanitized = stripCodeAndQuotes(body)
  const matches = sanitized.matchAll(TEAM_NEW_PATTERN)
  const keys = new Set<string>()
  for (const match of matches) {
    const key = match[1]!.trim().toUpperCase()
    if (key && key !== '{TEAM}') {
      keys.add(key)
    }
  }
  // The queued receipt schema allows 20 keys; extra ones must not poison it.
  return Array.from(keys).slice(0, 20)
}
