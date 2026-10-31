/**
 * Brand accent colours for telling agents apart at a glance. Used only for
 * tints (tiles, rails, rings) mixed into theme surfaces, never as text colour,
 * so contrast comes from the theme tokens in both light and dark.
 */
const BRAND_ACCENTS: Record<string, string> = {
  'harnesses/codex-cli': '#3b6cff',
  'harnesses/claude-code': '#d97757',
  'harnesses/gemini-cli': '#4285f4',
  'harnesses/opencode': '#0e9f8e',
  'harnesses/cline': '#d6409f',
  'harnesses/github-copilot': '#8250df',
  'harnesses/cursor': '#6b7280',
  'harnesses/antigravity': '#14b8a6',
  'harnesses/muse-code': '#0081fb',
  'harnesses/vscode': '#007acc',
  'providers/anthropic': '#d97757',
  'providers/google': '#4285f4',
  'providers/openai': '#10a37f',
  'providers/meta': '#0081fb',
  'providers/mistral': '#f2a73b',
  'providers/deepseek': '#4d6bfe',
}

/** Accent for a harness (preferred) or provider icon key; `null` when none is defined. */
export function resolveBrandAccent(
  iconKey: string | null | undefined
): string | null {
  return iconKey ? (BRAND_ACCENTS[iconKey] ?? null) : null
}
