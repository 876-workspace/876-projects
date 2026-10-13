import { AI_BRAND_MANIFEST } from './manifest'
import type {
  AiIdentity,
  HarnessEntry,
  ModelFamily,
  ProviderEntry,
} from './types'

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
  cline: 'Cline',
  vscode: 'Visual Studio Code',
  'github-copilot': 'GitHub Copilot',
  'chatgpt-web': 'ChatGPT',
}
const aliases: Record<string, string> = {
  codex: 'codex-cli',
  'codex-cli': 'codex-cli',
  claude: 'claude-code',
  muse: 'muse-code',
  'muse-spark-(muse-code)': 'muse-code',
  'open-code': 'opencode',
}

export const AI_HARNESSES: readonly HarnessEntry[] = Object.values(
  AI_BRAND_MANIFEST
)
  .filter((asset) => asset.category === 'harnesses')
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
]

export const AI_MODEL_FAMILIES: readonly ModelFamily[] = [
  {
    key: 'gpt',
    name: 'GPT',
    providerKey: 'openai',
    pattern: /^(?:openai\/)?(gpt)[-\s]?(\d+(?:\.\d+)?)(.*)$/i,
  },
  {
    key: 'claude',
    name: 'Claude',
    providerKey: 'anthropic',
    pattern: /^(?:anthropic\/)?(claude)(.*)$/i,
  },
  {
    key: 'gemini',
    name: 'Gemini',
    providerKey: 'google',
    pattern: /^(?:google\/)?(gemini)(.*)$/i,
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
]

export function resolveAiIdentity({
  harness,
  model,
  role,
}: {
  harness?: string | null
  model?: string | null
  role?: string | null
}): AiIdentity {
  const harnessKey = normalize(harness ?? '')
  const knownHarness = AI_HARNESSES.find(
    (entry) => entry.key === (aliases[harnessKey] ?? harnessKey)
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
