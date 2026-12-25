import { AI_BRAND_MANIFEST } from './manifest.js'
import type {
  AiBrandManifest,
  AiIdentity,
  HarnessEntry,
  ModelFamily,
  ProviderEntry,
} from './types.js'

const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')

const harnessNames: Record<string, string> = {
  'codex-cli': 'Codex',
  'claude-code': 'Claude Code',
  'muse-code': 'Muse Code',
  opencode: 'OpenCode',
  'hermes-agent': 'Hermes',
  pi: 'Pi',
  cline: 'Cline',
  vscode: 'Visual Studio Code',
  'github-copilot': 'GitHub Copilot',
  'chatgpt-web': 'ChatGPT',
  // Historical executions remain displayable; this is not an active catalog entry.
  'gemini-cli': 'Gemini CLI (legacy)',
}
/** Drawn with the app's plain cloud icon: an unnamed agent has no brand. */
export const CLOUD_AGENT_ICON_KEY = 'icons/cloud'

/**
 * Agents that run outside a machine 876 can see. Left out of the selectable
 * harnesses, since 876 cannot launch them.
 */
const CLOUD_AGENTS: readonly HarnessEntry[] = [
  {
    key: 'claude-duet',
    name: 'Claude Duet',
    iconKey: 'harnesses/claude-duet',
  },
  {
    key: 'codex-cloud',
    name: 'Codex cloud',
    iconKey: 'harnesses/codex-cli',
  },
  { key: 'grok-bot', name: 'Grok Bot', iconKey: 'harnesses/grok-build' },
  { key: 'cloud-agent', name: 'Cloud agent', iconKey: CLOUD_AGENT_ICON_KEY },
]
const aliases: Record<string, string> = {
  codex: 'codex-cli',
  'codex-cli': 'codex-cli',
  claude: 'claude-code',
  muse: 'muse-code',
  agy: 'antigravity',
  grok: 'grok-build',
  gemini: 'gemini-cli',
  hermes: 'hermes-agent',
  'pi-agent': 'pi',
  'pi-coding-agent': 'pi',
  'muse-spark-(muse-code)': 'muse-code',
  'open-code': 'opencode',
}

export function resolveHarnessKey(value: string): string {
  const key = normalize(value)
  return aliases[key] ?? key
}

export const AI_HARNESSES: readonly HarnessEntry[] = Object.values(
  AI_BRAND_MANIFEST
)
  .filter(
    (asset) =>
      asset.category === 'harnesses' &&
      asset.iconKey !== 'harnesses/gemini-cli' &&
      !CLOUD_AGENTS.some((agent) => asset.iconKey === `harnesses/${agent.key}`)
  )
  .map((asset) => {
    const key = asset.iconKey.slice('harnesses/'.length)
    return {
      key,
      iconKey: asset.iconKey,
      name:
        harnessNames[key] ??
        key
          .split('-')
          .map((part) => part[0].toUpperCase() + part.slice(1))
          .join(' '),
    }
  })

export const AI_PROVIDERS: readonly ProviderEntry[] = [
  { key: 'openai', name: 'OpenAI', iconKey: 'providers/openai' },
  { key: 'anthropic', name: 'Anthropic', iconKey: 'providers/anthropic' },
  { key: 'google', name: 'Google', iconKey: 'providers/google' },
  { key: 'meta', name: 'Meta', iconKey: 'providers/meta' },
  { key: 'deepseek', name: 'DeepSeek', iconKey: 'providers/deepseek' },
  { key: 'moonshot', name: 'Moonshot', iconKey: 'providers/moonshot' },
  { key: 'xai', name: 'xAI', iconKey: 'providers/xai' },
  { key: 'mistral', name: 'Mistral', iconKey: 'providers/mistral' },
  { key: 'tencent', name: 'Tencent', iconKey: 'providers/tencent' },
  { key: 'alibaba', name: 'Alibaba', iconKey: 'providers/alibaba' },
  { key: 'zai', name: 'Z.ai', iconKey: 'providers/zai' },
  { key: 'minimax', name: 'MiniMax', iconKey: 'providers/minimax' },
  { key: 'xiaomi', name: 'Xiaomi', iconKey: 'providers/xiaomi' },
  { key: 'stepfun', name: 'StepFun', iconKey: 'providers/stepfun' },
  { key: 'meituan', name: 'Meituan', iconKey: 'providers/meituan' },
  { key: 'vercel', name: 'Vercel AI Gateway', iconKey: 'providers/vercel' },
]

export const AI_MODEL_FAMILIES: readonly ModelFamily[] = [
  {
    key: 'gpt',
    name: 'GPT',
    providerKey: 'openai',
    pattern: /^(?:openai\/)?(gpt)(?:[-\s]?(\d+(?:\.\d+)?))?(.*)$/i,
  },
  {
    key: 'claude',
    name: 'Claude',
    providerKey: 'anthropic',
    pattern: /^(?:anthropic\/)?(claude)(.*)$/i,
    logo: 'models/claude',
  },
  {
    key: 'gemini',
    name: 'Gemini',
    providerKey: 'google',
    pattern: /^(?:google\/)?(gemini)(.*)$/i,
    logo: 'models/gemini',
  },
  { key: 'muse', name: 'Muse', providerKey: 'meta', pattern: /^(muse)(.*)$/i },
  {
    key: 'deepseek',
    name: 'DeepSeek',
    providerKey: 'deepseek',
    pattern: /^(deepseek)(.*)$/i,
  },
  {
    key: 'kimi',
    name: 'Kimi',
    providerKey: 'moonshot',
    pattern: /^(kimi)(.*)$/i,
  },
  { key: 'grok', name: 'Grok', providerKey: 'xai', pattern: /^(grok)(.*)$/i },
  {
    key: 'hy',
    name: 'Hy',
    providerKey: 'tencent',
    pattern: /^(?:tencent\/)?(hy)(?:$|[\s-\d].*)$/i,
  },
  {
    key: 'qwen',
    name: 'Qwen',
    providerKey: 'alibaba',
    pattern: /^(?:alibaba\/|qwen\/)?(qwen)(.*)$/i,
  },
  {
    key: 'glm',
    name: 'GLM',
    providerKey: 'zai',
    pattern: /^(?:zai\/|z-ai\/|zhipu(?:ai)?\/)?(glm)(?:$|[\s-\d].*)$/i,
  },
  {
    key: 'minimax',
    name: 'MiniMax',
    providerKey: 'minimax',
    pattern: /^(?:minimax(?:ai)?\/)?(minimax)(.*)$/i,
  },
  {
    key: 'mimo',
    name: 'MiMo',
    providerKey: 'xiaomi',
    pattern: /^(?:xiaomi\/)?(mimo)(?:$|[\s-\d].*)$/i,
  },
  {
    key: 'step',
    name: 'Step',
    providerKey: 'stepfun',
    pattern: /^(?:stepfun\/)?(step)(?:$|[\s-\d].*|audio.*)$/i,
  },
  {
    key: 'longcat',
    name: 'LongCat',
    providerKey: 'meituan',
    pattern: /^(?:meituan\/|longcat\/)?(longcat)(.*)$/i,
  },
]

// Raw runtime identifiers often carry routing qualifiers ("Muse Spark
// (muse-spark) via Muse Code"). Strip them before display formatting.
// Apply only to raw identifier inputs — server display names such as
// "GPT 6 Sol (DB)" keep their parenthetical qualifiers.
export function cleanRawModelIdentifier(identifier: string): string {
  const model = identifier.replace(/\s+via\s+.+$/i, '').trim()
  const stem = normalize(model.replace(/\s*\([^)]*\)/g, ''))
  return model
    .replace(/\s*\(([^)]*)\)/g, (match, qualifier: string) => {
      const key = normalize(qualifier)
      const isHarness = AI_HARNESSES.some(
        (harness) =>
          harness.key === (aliases[key] ?? key) ||
          normalize(harness.name) === key
      )
      return isHarness || key === stem ? '' : match
    })
    .trim()
}

export function resolveModelLogoKey(
  {
    model,
    iconKey,
    developerLogoKey,
  }: {
    model?: string | null
    iconKey?: string | null
    developerLogoKey?: string | null
  },
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): string | null {
  const hasManifestEntry = (key: string) =>
    key.length > 0 && Object.hasOwn(manifest, key) && Boolean(manifest[key])

  const trimmedIcon = iconKey?.trim() ?? ''
  if (trimmedIcon.startsWith('models/') && hasManifestEntry(trimmedIcon)) {
    return trimmedIcon
  }

  const rawModel = model?.trim() ?? ''
  if (rawModel) {
    const candidate = rawModel.includes('/')
      ? rawModel.slice(rawModel.lastIndexOf('/') + 1).trim()
      : rawModel
    const family =
      AI_MODEL_FAMILIES.find((entry) => entry.pattern.test(rawModel)) ??
      (candidate !== rawModel
        ? AI_MODEL_FAMILIES.find((entry) => entry.pattern.test(candidate))
        : undefined)
    if (family?.logo && hasManifestEntry(family.logo)) {
      return family.logo
    }
    if (family?.providerKey) {
      const providerLogoKey = `providers/${family.providerKey}`
      if (hasManifestEntry(providerLogoKey)) {
        return providerLogoKey
      }
    }
  }

  const trimmedDeveloperLogo = developerLogoKey?.trim() ?? ''
  if (hasManifestEntry(trimmedDeveloperLogo)) {
    return trimmedDeveloperLogo
  }

  if (hasManifestEntry(trimmedIcon)) {
    return trimmedIcon
  }

  return null
}

export function resolveAiIdentity({
  harness,
  model,
  role,
}: {
  harness?: string | null
  model?: string | null
  role?: string | null
}): AiIdentity {
  const harnessKey = resolveHarnessKey(harness ?? '')
  // Read-only identity for stored executions; excluded from selectable harnesses.
  const knownHarness =
    harnessKey === 'gemini-cli'
      ? {
          key: harnessKey,
          name: harnessNames[harnessKey]!,
          iconKey: 'harnesses/gemini-cli',
        }
      : [...AI_HARNESSES, ...CLOUD_AGENTS].find(
          (entry) => entry.key === harnessKey
        )
  const rawModel = model?.trim() ?? ''
  const family = AI_MODEL_FAMILIES.find((entry) => entry.pattern.test(rawModel))
  const provider = AI_PROVIDERS.find(
    (entry) => entry.key === family?.providerKey
  )
  const suffix = family
    ? rawModel
        .replace(/^[^/]+\//, '')
        .replace(new RegExp(`^${family.key}[\\s-]*`, 'i'), '')
    : ''
  const modelName = family
    ? `${family.name} ${suffix
        .split(/[-\s]+/)
        .map((part) =>
          /^\d/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)
        )
        .join(' ')}`.trim()
    : (rawModel.includes('-')
        ? rawModel
            .split(/[-\s]+/)
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ')
        : rawModel) || 'Unknown model'
  return {
    harness: knownHarness ?? {
      key: harnessKey,
      name:
        harnessKey
          .split('-')
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ') || 'Unknown harness',
      iconKey: null,
    },
    model: {
      key: normalize(rawModel),
      name: modelName,
      iconKey: provider?.iconKey ?? null,
      providerKey: provider?.key ?? null,
    },
    role: role ?? null,
    unresolved: !knownHarness || !family,
  }
}
