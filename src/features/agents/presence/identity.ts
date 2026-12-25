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
  // Cloud agents come before the products they are named after.
  [/^claude[-\s]duet$/i, 'claude-duet'],
  [/^codex[-\s]cloud$/i, 'codex-cloud'],
  [/^grok[-\s]bot$/i, 'grok-bot'],
  [/^cloud[-\s]agent$/i, 'cloud-agent'],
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
/** Brand names whose capitalisation is not a plain first-letter capital. */
const BRAND_NAMES: Record<string, string> = { deepseek: 'DeepSeek' }
const GENERIC =
  /^(general[-\s]?purpose|default|unknown|agent|subagent|orchestrator|explore|worker|agent session|.* session)$/i
const UNAMBIGUOUS_EFFORT_SUFFIX =
  /(?:[-_\s]+|\s*\(\s*)(xhigh|extra[-_\s]?high|high|medium|low|minimal)(?:\s*\))?$/i
const MAX_EFFORT_SUFFIX = /(?:[-_\s]+|\s*\(\s*)(max)(?:\s*\))?$/i

/**
 * Strips a trailing reasoning-effort qualifier baked into a raw model
 * identifier (e.g. `gemini-4-neon-high` -> `gemini-4-neon`,
 * `Gemini 4 Neon (Medium)` -> `Gemini 4 Neon`) so the model name never
 * duplicates the effort chip. Preserves model names whose own tier is `max`
 * (like `qwen4-max`).
 */
export function stripReasoningEffortSuffix(
  raw: string,
  reasoningEffort?: string | null
): { model: string; inferredEffort: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) return { model: trimmed, inferredEffort: null }

  const unambiguous = trimmed.match(UNAMBIGUOUS_EFFORT_SUFFIX)
  if (unambiguous) {
    const candidate = trimmed.slice(0, unambiguous.index).trim()
    if (candidate) {
      return {
        model: candidate,
        inferredEffort: unambiguous[1]!.toLowerCase().replace(/[\s_]+/g, '-'),
      }
    }
  }

  if (reasoningEffort?.trim().toLowerCase() === 'max') {
    const maxMatch = trimmed.match(MAX_EFFORT_SUFFIX)
    if (maxMatch) {
      const candidate = trimmed.slice(0, maxMatch.index).trim()
      const candidateTokens = candidate.split(/[-_\s/]+/).filter(Boolean)
      if (candidateTokens.length >= 2) {
        return { model: candidate, inferredEffort: 'max' }
      }
    }
  }

  return { model: trimmed, inferredEffort: null }
}

const harnessLabels: Record<string, string> = {
  'claude-code': 'Claude Code',
  'codex-cli': 'Codex',
  opencode: 'OpenCode',
  'gemini-cli': 'Gemini CLI (legacy)',
  antigravity: 'Antigravity',
  'hermes-agent': 'Hermes',
  pi: 'Pi',
}

/** "claude-sonnet-5-5" -> "Claude Sonnet 5.5"; drops vendor prefix, dates, and trailing effort. */
export function prettifyModelName(
  raw: string,
  reasoningEffort?: string | null
): string {
  const { model: withoutEffort } = stripReasoningEffortSuffix(
    raw,
    reasoningEffort
  )
  const stem = withoutEffort
    .trim()
    .replace(/^(anthropic|openai|opencode|google|deepseek)\//i, '')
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
        : BRAND_NAMES[token.toLowerCase()]
          ? BRAND_NAMES[token.toLowerCase()]!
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
  reasoningEffort,
}: {
  harness?: string | null
  model?: string | null
  reasoningEffort?: string | null
}): PresenceIdentity {
  const rawHarness = harness?.trim() ?? ''
  const rawModel = model?.trim() ?? ''
  const { model: cleanModel } = stripReasoningEffortSuffix(
    rawModel,
    reasoningEffort
  )
  const base = resolveAiIdentity({ harness: rawHarness, model: cleanModel })

  const harnessKey = firstMatch(HARNESS_PATTERNS, rawHarness)
    ? firstMatch(HARNESS_PATTERNS, rawHarness)!
    : resolveHarnessKey(rawHarness)
  const harnessIconKey =
    resolveBrandIcon(`harnesses/${harnessKey}`)?.iconKey ??
    base.harness.iconKey ??
    null
  const harnessName = !rawHarness
    ? UNKNOWN_HARNESS
    : (harnessLabels[harnessKey] ??
      (base.harness.iconKey ? base.harness.name : rawHarness))

  const hasModel = cleanModel.length > 0 && !isGenericAgentName(cleanModel)
  const iconKey = hasModel
    ? (firstMatch(PROVIDER_PATTERNS, cleanModel) ?? base.model.iconKey)
    : null
  return {
    harnessName,
    harnessIconKey,
    modelName: hasModel ? prettifyModelName(cleanModel, reasoningEffort) : null,
    modelIconKey: iconKey && resolveBrandIcon(iconKey) ? iconKey : null,
  }
}
