/**
 * Compatibility fallback for delivery identity display data.
 *
 * @deprecated Canonical icon truth lives in `@876/ai-branding` (generated
 * manifest + resolvers). This module stays importable with a frozen API for
 * display names, routes, and filter tables until PROJ-621 (A1) ships the
 * static registry. Do not add new keys here; resolve new icons in
 * `@876/ai-branding` instead.
 */
export type DeliveryProvider = {
  key: string
  name: string
  iconKey: string
}

export type DeliveryHarness = {
  key: string
  name: string
  iconKey: string
  providerKey?: string
}

export type DeliveryModel = {
  key: string
  name: string
  providerKey: string
  iconKey?: string
}

export type DeliveryRoute = {
  key: string
  name: string
  gatewayProviderKey: string | null
}

export type DeliveryHarnessRoute = {
  harnessKey: string
  routeKey: string
  providerKey: string | null
}

export const DELIVERY_PROVIDERS: readonly DeliveryProvider[] = [
  { key: 'openai', name: 'OpenAI', iconKey: 'providers/openai' },
  { key: 'anthropic', name: 'Anthropic', iconKey: 'providers/anthropic' },
  { key: 'google', name: 'Google', iconKey: 'providers/google' },
  { key: 'meta', name: 'Meta', iconKey: 'providers/meta' },
  { key: 'deepseek', name: 'DeepSeek', iconKey: 'providers/deepseek' },
  { key: 'moonshot', name: 'Moonshot', iconKey: 'providers/moonshot' },
  { key: 'openrouter', name: 'OpenRouter', iconKey: 'providers/openrouter' },
  { key: 'xai', name: 'Grok', iconKey: 'providers/xai' },
  { key: 'mistral', name: 'Mistral', iconKey: 'providers/mistral' },
  { key: 'alibaba', name: 'Alibaba', iconKey: 'providers/qwen' },
  { key: 'microsoft', name: 'Microsoft', iconKey: 'providers/microsoft' },
  { key: 'zhipu', name: 'Zhipu', iconKey: 'providers/zhipu' },
]

export const DELIVERY_HARNESSES: readonly DeliveryHarness[] = [
  { key: 'claude-code', name: 'Claude Code', iconKey: 'harnesses/claude-code' },
  { key: 'cursor', name: 'Cursor', iconKey: 'harnesses/cursor' },
  { key: 'codex-cli', name: 'Codex CLI', iconKey: 'harnesses/codex-cli' },
  { key: 'cline', name: 'Cline', iconKey: 'harnesses/cline' },
  { key: 'opencode', name: 'OpenCode', iconKey: 'harnesses/opencode' },
  {
    key: 'command-code',
    name: 'Command Code',
    iconKey: 'harnesses/command-code',
  },
  {
    key: 'chatgpt-web',
    name: 'ChatGPT Web',
    iconKey: 'harnesses/chatgpt-web',
  },
  { key: 'muse-code', name: 'Muse Code', iconKey: 'harnesses/muse-code' },
  {
    key: 'vscode',
    name: 'Visual Studio Code',
    iconKey: 'harnesses/vscode',
    providerKey: 'microsoft',
  },
  { key: 'kilo-code', name: 'Kilo Code', iconKey: 'harnesses/kilo-code' },
  {
    key: 'antigravity',
    name: 'Antigravity',
    iconKey: 'harnesses/antigravity',
    providerKey: 'google',
  },
  {
    key: 'github-copilot',
    name: 'GitHub Copilot',
    iconKey: 'harnesses/github-copilot',
  },
]

export const DELIVERY_MODELS: readonly DeliveryModel[] = [
  {
    key: 'gpt-6-sol',
    name: 'GPT-6 Sol',
    providerKey: 'openai',
    iconKey: 'providers/openai',
  },
  {
    key: 'gpt-6-luna',
    name: 'GPT-6 Luna',
    providerKey: 'openai',
    iconKey: 'providers/openai',
  },
  {
    key: 'gpt-6-astra',
    name: 'GPT-6 Astra',
    providerKey: 'openai',
    iconKey: 'providers/openai',
  },
  {
    key: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    providerKey: 'anthropic',
    iconKey: 'providers/anthropic',
  },
  {
    key: 'claude-sonnet-5',
    name: 'Claude Sonnet 5',
    providerKey: 'anthropic',
    iconKey: 'providers/anthropic',
  },
  {
    key: 'claude-fable-5-1',
    name: 'Claude Fable 5.1',
    providerKey: 'anthropic',
    iconKey: 'providers/anthropic',
  },
  {
    key: 'muse-spark-1.3-contributor',
    name: 'Muse Spark 1.3 Contributor',
    providerKey: 'meta',
    iconKey: 'providers/meta',
  },
  {
    key: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    providerKey: 'deepseek',
    iconKey: 'providers/deepseek',
  },
  {
    key: 'gemini-3.1-pro',
    name: 'Gemini 3.1 Pro',
    providerKey: 'google',
    iconKey: 'models/gemini',
  },
  {
    key: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    providerKey: 'google',
    iconKey: 'models/gemini',
  },
  {
    key: 'nex-agi/nex-n2.5-pro',
    name: 'Nex N2.5 Pro',
    providerKey: 'openrouter',
    iconKey: 'providers/openrouter',
  },
  {
    key: 'kimi-k3',
    name: 'Kimi K3',
    providerKey: 'moonshot',
    iconKey: 'providers/moonshot',
  },
  {
    key: 'glm-5.3',
    name: 'GLM 5.3',
    providerKey: 'zhipu',
    iconKey: 'providers/zhipu',
  },
  {
    key: 'deepseek-v4-pro',
    name: 'DeepSeek V4 Pro',
    providerKey: 'deepseek',
    iconKey: 'providers/deepseek',
  },
]

export const DELIVERY_ROUTES: readonly DeliveryRoute[] = [
  { key: 'native', name: 'Native', gatewayProviderKey: null },
  { key: 'muse', name: 'Muse', gatewayProviderKey: 'meta' },
  { key: 'openrouter', name: 'OpenRouter', gatewayProviderKey: 'openrouter' },
  { key: 'cline-free', name: 'Cline Free', gatewayProviderKey: null },
  { key: 'opencode-free', name: 'OpenCode Free', gatewayProviderKey: null },
  { key: 'command-code', name: 'Command Code', gatewayProviderKey: null },
]

export const DELIVERY_HARNESS_ROUTES: readonly DeliveryHarnessRoute[] = [
  { harnessKey: 'codex-cli', routeKey: 'native', providerKey: 'openai' },
  { harnessKey: 'codex-cli', routeKey: 'muse', providerKey: 'meta' },
  { harnessKey: 'codex-cli', routeKey: 'openrouter', providerKey: null },
  { harnessKey: 'cline', routeKey: 'cline-free', providerKey: null },
  { harnessKey: 'cline', routeKey: 'openrouter', providerKey: null },
  { harnessKey: 'opencode', routeKey: 'opencode-free', providerKey: null },
  { harnessKey: 'command-code', routeKey: 'command-code', providerKey: null },
  { harnessKey: 'claude-code', routeKey: 'native', providerKey: 'anthropic' },
  { harnessKey: 'cursor', routeKey: 'native', providerKey: null },
  { harnessKey: 'muse-code', routeKey: 'native', providerKey: 'meta' },
  { harnessKey: 'chatgpt-web', routeKey: 'native', providerKey: 'openai' },
  { harnessKey: 'vscode', routeKey: 'native', providerKey: 'microsoft' },
  { harnessKey: 'kilo-code', routeKey: 'native', providerKey: null },
  { harnessKey: 'kilo-code', routeKey: 'openrouter', providerKey: null },
  { harnessKey: 'antigravity', routeKey: 'native', providerKey: 'google' },
  { harnessKey: 'github-copilot', routeKey: 'native', providerKey: null },
]

export const DELIVERY_MODULE_KEY = 'delivery'

export const DELIVERY_MODULE_DEFINITION = {
  key: DELIVERY_MODULE_KEY,
  label: 'Delivery',
  description:
    'Plan implementation runs, dispatch agent briefs, and verify delivery work.',
  optional: true,
  enabledByDefault: true,
} as const

const KNOWN_ICON_KEYS = new Set<string>([
  ...DELIVERY_PROVIDERS.map((provider) => provider.iconKey),
  ...DELIVERY_HARNESSES.map((harness) => harness.iconKey),
  ...DELIVERY_MODELS.flatMap((model) => (model.iconKey ? [model.iconKey] : [])),
])

export function isKnownDeliveryIcon(iconKey: string): boolean {
  return KNOWN_ICON_KEYS.has(iconKey)
}

export function fallbackInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0)
  const letters = words
    .slice(0, 2)
    .map((word) => word.slice(0, 1).toUpperCase())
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

export function findDeliveryRoute(key: string): DeliveryRoute | null {
  return DELIVERY_ROUTES.find((route) => route.key === key) ?? null
}

export function listDeliveryHarnessRoutes(
  harnessKey: string
): DeliveryHarnessRoute[] {
  return DELIVERY_HARNESS_ROUTES.filter(
    (entry) => entry.harnessKey === harnessKey
  )
}

export function isDeliveryRouteForHarness(
  harnessKey: string,
  routeKey: string
): boolean {
  return DELIVERY_HARNESS_ROUTES.some(
    (entry) => entry.harnessKey === harnessKey && entry.routeKey === routeKey
  )
}

export function resolveDeliveryModelIconKey(model: DeliveryModel): string {
  if (model.iconKey && isKnownDeliveryIcon(model.iconKey)) return model.iconKey
  const provider = findDeliveryProvider(model.providerKey)
  if (provider) return provider.iconKey
  return model.iconKey ?? ''
}
