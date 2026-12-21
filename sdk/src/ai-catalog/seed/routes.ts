import type { SeedHarnessRoute, SeedRoute } from './types.js'

// Routes are delivery paths/gateways, not credentials. Managed vs user-owned
// and auth details arrive via discovery; the seed records the stable set.
export const SEED_ROUTES: SeedRoute[] = [
  {
    key: 'native',
    name: 'Native',
    gatewayProviderKey: null,
    kind: 'native',
    status: 'active',
  },
  {
    key: 'muse',
    name: 'Muse',
    gatewayProviderKey: 'meta',
    kind: 'subscription',
    status: 'active',
  },
  {
    key: 'openrouter',
    name: 'OpenRouter',
    gatewayProviderKey: 'openrouter',
    kind: 'gateway',
    status: 'active',
  },
  {
    key: 'vercel-ai-gateway',
    name: 'Vercel AI Gateway',
    gatewayProviderKey: null,
    kind: 'gateway',
    status: 'active',
  },
  {
    key: 'cline-free',
    name: 'Cline Free',
    gatewayProviderKey: null,
    kind: 'subscription',
    status: 'active',
  },
  {
    key: 'opencode-free',
    name: 'OpenCode Free',
    gatewayProviderKey: null,
    kind: 'subscription',
    status: 'active',
  },
  {
    key: 'command-code',
    name: 'Command Code',
    gatewayProviderKey: null,
    kind: 'local',
    status: 'active',
  },
]

export const SEED_HARNESS_ROUTES: SeedHarnessRoute[] = [
  { harnessKey: 'codex-cli', routeKey: 'native', providerKey: 'openai' },
  { harnessKey: 'codex-cli', routeKey: 'muse', providerKey: 'meta' },
  { harnessKey: 'codex-cli', routeKey: 'openrouter', providerKey: null },
  {
    harnessKey: 'codex-cli',
    routeKey: 'vercel-ai-gateway',
    providerKey: null,
  },
  { harnessKey: 'codex-app', routeKey: 'native', providerKey: 'openai' },
  { harnessKey: 'cline', routeKey: 'cline-free', providerKey: null },
  { harnessKey: 'cline', routeKey: 'openrouter', providerKey: null },
  { harnessKey: 'opencode', routeKey: 'opencode-free', providerKey: null },
  { harnessKey: 'opencode', routeKey: 'openrouter', providerKey: null },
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
  { harnessKey: 'junie', routeKey: 'native', providerKey: null },
  { harnessKey: 'cline', routeKey: 'native', providerKey: null },
  { harnessKey: 'roo-code', routeKey: 'native', providerKey: null },
  { harnessKey: 'aider', routeKey: 'native', providerKey: null },
  { harnessKey: 'goose', routeKey: 'native', providerKey: null },
  { harnessKey: 'hermes-agent', routeKey: 'native', providerKey: null },
]
