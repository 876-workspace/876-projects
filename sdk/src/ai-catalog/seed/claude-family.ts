/**
 * Claude model keys follow `claude-<family>-<major>[-<minor>]`, for example
 * `claude-sonnet-5-6`. Dated snapshots such as `claude-opus-4-1-20250805` and
 * other key shapes are not release keys and do not match.
 */
const CLAUDE_MODEL_KEY =
  /^claude-(sonnet|opus|haiku|fable)-(\d{1,2}(?:-\d{1,2})?)$/

export type ClaudeModelKey = {
  family: 'sonnet' | 'opus' | 'haiku' | 'fable'
  /** `claude-sonnet-5-6` is `[5, 6]`; `claude-fable-5` is `[5]`. */
  version: number[]
}

export function parseClaudeModelKey(key: string): ClaudeModelKey | null {
  const match = CLAUDE_MODEL_KEY.exec(key)
  if (!match) return null
  return {
    family: match[1] as ClaudeModelKey['family'],
    version: match[2]!.split('-').map(Number),
  }
}

/** Positive when `a` is the newer version. A missing minor counts as zero. */
export function compareClaudeVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

/** The highest-version model key of each Claude family among `keys`. */
export function newestClaudeModelKeys(
  keys: Iterable<string>
): Partial<Record<ClaudeModelKey['family'], string>> {
  const newest = new Map<
    ClaudeModelKey['family'],
    { key: string; version: number[] }
  >()
  for (const key of keys) {
    const parsed = parseClaudeModelKey(key)
    if (!parsed) continue
    const current = newest.get(parsed.family)
    if (!current || compareClaudeVersions(parsed.version, current.version) > 0)
      newest.set(parsed.family, { key, version: parsed.version })
  }
  return Object.fromEntries(
    [...newest].map(([family, { key }]) => [family, key])
  )
}

/**
 * Efforts a Claude Code binding offers when no bound model of its family
 * shows which to use, with the default the 5.x bindings carry.
 */
export const CLAUDE_CODE_STANDARD_EFFORTS = [
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const
export const CLAUDE_CODE_STANDARD_DEFAULT_EFFORT = 'medium'

/** Efforts Antigravity exposes for its Claude models, one raw model id each. */
export const ANTIGRAVITY_CLAUDE_EFFORTS = ['low', 'medium', 'high'] as const
