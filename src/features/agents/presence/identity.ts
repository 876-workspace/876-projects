import {
  resolveAiIdentity,
  resolveHarnessKey,
} from '@876/projects/shared/ai-branding/identity'
import { resolveBrandIcon } from '@876/projects/shared/ai-branding/resolver'

/**
 * Presentation identity for a reported (harness, model) pair. Reported values
 * are free text from many harnesses ("codex", "claude-sonnet-5-5",
 * "opencode/glm-5.3-flash-free"), so this layers lenient matching over the
 * canonical branding resolver, preserving unknown model identifiers.
 */
export type PresenceIdentity = {
  harnessName: string
  harnessIconKey: string | null
  modelName: string | null
  /** Model brand: provider mark for the model family, else null. */
  modelIconKey: string | null
}

const PROVIDER_PATTERNS: readonly [RegExp, string][] = [
  [/(^|[/\s-])claude|anthropic/i, 'providers/anthropic'],
  [/(^|[/\s-])(gpt|chatgpt|o[1-9]\b|codex)|openai/i, 'providers/openai'],
  [/gemini|gemma|google/i, 'providers/google'],
  [/glm|zhipu|z-ai/i, 'providers/zhipu'],
  [/kimi|moonshot/i, 'providers/moonshot'],
  [/deepseek/i, 'providers/deepseek'],
  [/qwen/i, 'providers/qwen'],
  [/grok|xai/i, 'providers/xai'],
  [/mistral|codestral|devstral/i, 'providers/mistral'],
  [/llama|muse|meta\//i, 'providers/meta'],
  [/minimax/i, 'providers/minimax'],
  [/mimo|xiaomi/i, 'providers/xiaomi'],
]

const HARNESS_PATTERNS: readonly [RegExp, string][] = [
  [/claude/i, 'claude-code'],
  [/codex/i, 'codex-cli'],
  [/open[-\s]?code/i, 'opencode'],
  [/agy|antigravity/i, 'antigravity'],
  [/hermes/i, 'hermes-agent'],
  [/^pi(?:[-\s]?(?:agent|coding[-\s]?agent))?$/i, 'pi'],
  [/^gemini(?:-cli)?$/i, 'gemini-cli'],
  [/cursor/i, 'cursor'],
  [/command[-\s]?code/i, 'command-code'],
]

const ACRONYMS = new Set(['gpt', 'glm', 'xai', 'ai'])
const GENERIC =
  /^(general[-\s]?purpose|default|unknown|agent|subagent|orchestrator|explore|worker|agent session|.* session)$/i

const harnessLabels: Record<string, string> = {
  'claude-code': 'Claude Code',
  'codex-cli': 'Codex',
  opencode: 'OpenCode',
  'gemini-cli': 'Gemini CLI (legacy)',
  antigravity: 'Antigravity',
  'hermes-agent': 'Hermes',
  pi: 'Pi',
}

/** "claude-sonnet-5-5" -> "Claude Sonnet 5.5"; drops vendor prefix and dates. */
export function prettifyModelName(raw: string): string {
  const stem = raw.trim().replace(/^(anthropic|openai|opencode|google)\//i, '')
  const tokens = stem
    .split(/[-_\s]+/)
    .filter((token) => token && !/^\d{8}$/.test(token))
  const merged: string[] = []
  for (const token of tokens) {
    const last = merged[merged.length - 1]
    if (/^\d$/.test(token) && last && /^\d+(\.\d+)*$/.test(last)) {
      merged[merged.length - 1] = `${last}.${token}`
    } else merged.push(token)
  }
  return merged
    .map((token) =>
      ACRONYMS.has(token.toLowerCase())
        ? token.toUpperCase()
        : /^\d/.test(token)
          ? token
          : token.charAt(0).toUpperCase() + token.slice(1)
    )
    .join(' ')
}

const firstMatch = (patterns: readonly [RegExp, string][], value: string) =>
  patterns.find(([pattern]) => pattern.test(value))?.[1] ?? null

/** True for placeholder values that must never be shown as a name. */
export const isGenericAgentName = (value: string | null | undefined) =>
  !value || GENERIC.test(value.trim())

/** Harness name when none was reported; never shown on a queued row. */
export const UNKNOWN_HARNESS = 'Unknown harness'

export function resolvePresenceIdentity({
  harness,
  model,
}: {
  harness?: string | null
  model?: string | null
}): PresenceIdentity {
  const rawHarness = harness?.trim() ?? ''
  const rawModel = model?.trim() ?? ''
  const base = resolveAiIdentity({ harness: rawHarness, model: rawModel })

  const harnessKey = firstMatch(HARNESS_PATTERNS, rawHarness)
    ? firstMatch(HARNESS_PATTERNS, rawHarness)!
    : resolveHarnessKey(rawHarness)
  const harnessIconKey =
    resolveBrandIcon(`harnesses/${harnessKey}`)?.iconKey ?? base.harness.iconKey
  const harnessName = !rawHarness
    ? UNKNOWN_HARNESS
    : (harnessLabels[harnessKey] ??
      (base.harness.iconKey ? base.harness.name : rawHarness))

  const hasModel = rawModel.length > 0 && !isGenericAgentName(rawModel)
  const iconKey = hasModel
    ? (firstMatch(PROVIDER_PATTERNS, rawModel) ?? base.model.iconKey)
    : null
  return {
    harnessName,
    harnessIconKey,
    modelName: hasModel ? prettifyModelName(rawModel) : null,
    modelIconKey: iconKey && resolveBrandIcon(iconKey) ? iconKey : null,
  }
}
