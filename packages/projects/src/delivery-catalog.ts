export type DeliveryProvider = {
  key: string
  name: string
  iconKey: string
}

export type DeliveryHarness = {
  key: string
  name: string
  iconKey: string
}

export type DeliveryModel = {
  key: string
  name: string
  providerKey: string
  iconKey: string
}

export const DELIVERY_PROVIDERS: readonly DeliveryProvider[] = [
  { key: 'openai', name: 'OpenAI', iconKey: 'providers/openai' },
  { key: 'anthropic', name: 'Anthropic', iconKey: 'providers/anthropic' },
  { key: 'google', name: 'Google', iconKey: 'providers/google' },
  { key: 'meta', name: 'Meta', iconKey: 'providers/meta' },
  { key: 'deepseek', name: 'DeepSeek', iconKey: 'providers/deepseek' },
  { key: 'moonshot', name: 'Moonshot', iconKey: 'providers/moonshot' },
  { key: 'openrouter', name: 'OpenRouter', iconKey: 'providers/openrouter' },
]

export const DELIVERY_HARNESSES: readonly DeliveryHarness[] = [
  { key: 'claude-code', name: 'Claude Code', iconKey: 'harnesses/claude-code' },
  { key: 'codex-cli', name: 'Codex CLI', iconKey: 'harnesses/codex-cli' },
  { key: 'cline', name: 'Cline', iconKey: 'harnesses/cline' },
  { key: 'opencode', name: 'OpenCode', iconKey: 'harnesses/opencode' },
  { key: 'command-code', name: 'Command Code', iconKey: 'harnesses/command-code' },
  { key: 'chatgpt-web', name: 'ChatGPT Web', iconKey: 'harnesses/chatgpt-web' },
  { key: 'muse-code', name: 'Muse Code', iconKey: 'harnesses/muse-code' },
]

export const DELIVERY_MODELS: readonly DeliveryModel[] = [
  { key: 'gpt-6-sol', name: 'GPT-6 Sol', providerKey: 'openai', iconKey: 'providers/openai' },
  { key: 'gpt-6-luna', name: 'GPT-6 Luna', providerKey: 'openai', iconKey: 'providers/openai' },
  { key: 'gpt-6-astra', name: 'GPT-6 Astra', providerKey: 'openai', iconKey: 'providers/openai' },
  { key: 'claude-opus-5-5', name: 'Claude Opus 5.5', providerKey: 'anthropic', iconKey: 'providers/anthropic' },
  { key: 'claude-sonnet-5', name: 'Claude Sonnet 5', providerKey: 'anthropic', iconKey: 'providers/anthropic' },
  { key: 'claude-fable-5-1', name: 'Claude Fable 5.1', providerKey: 'anthropic', iconKey: 'providers/anthropic' },
  { key: 'muse-spark-1.3-contributor', name: 'Muse Spark 1.3 Contributor', providerKey: 'meta', iconKey: 'providers/meta' },
  { key: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', providerKey: 'deepseek', iconKey: 'providers/deepseek' },
]

export const DELIVERY_MODULE_KEY = 'delivery'

export const DELIVERY_MODULE_DEFINITION = {
  key: DELIVERY_MODULE_KEY,
  label: 'Delivery',
  description: 'Plan implementation runs, dispatch agent briefs, and verify delivery work.',
  optional: true,
  enabledByDefault: true,
} as const

const KNOWN_ICON_KEYS = new Set<string>([
  ...DELIVERY_PROVIDERS.map((provider) => provider.iconKey),
  ...DELIVERY_HARNESSES.map((harness) => harness.iconKey),
  ...DELIVERY_MODELS.map((model) => model.iconKey),
])

export function isKnownDeliveryIcon(iconKey: string): boolean {
  return KNOWN_ICON_KEYS.has(iconKey)
}

export function fallbackInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word.length > 0)
  const letters = words.slice(0, 2).map((word) => word.slice(0, 1).toUpperCase())
  return letters.length > 0 ? letters.join('') : '?'
}

export function findDeliveryProvider(key: string): DeliveryProvider | null {
  return DELIVERY_PROVIDERS.find((provider) => provider.key === key) ?? null
}

export function findDeliveryHarness(key: string): DeliveryHarness | null {
  return DELIVERY_HARNESSES.find((harness) => harness.key === key) ?? null
}

export function findDeliveryModel(key: string): DeliveryModel | null {
  return DELIVERY_MODELS.find((model) => model.key === key) ?? null
}
