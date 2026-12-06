import type { SeedHarnessModelInput as SeedHarnessModel } from './types.js'

const V = '2026-12-06'
const LEGACY_VERIFIED = '2026-10-11'

const CODEX_EFFORT_AND_TIER = [
  {
    semanticKey: 'reasoning.effort',
    rawKey: 'reasoning_effort',
    type: 'select',
    options: ['low', 'medium', 'high', 'xhigh', 'max'],
  },
  {
    semanticKey: 'service-tier',
    rawKey: 'service_tier',
    label: 'Service tier',
    type: 'select',
    options: ['standard', 'priority'],
  },
] as const satisfies SeedHarnessModel['optionDescriptors']

const CLAUDE_EFFORT_OPTIONS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

function antigravityBindings(
  modelKey: string,
  efforts: readonly string[]
): SeedHarnessModel[] {
  return efforts.map((effort) => ({
    harnessKey: 'antigravity',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier: `${modelKey}-${effort}`,
    sourceKey: 'google',
    lastVerifiedAt: V,
    impliedOptions: { effort },
    optionDescriptors: [],
  }))
}

// Harness-specific model exposure. The same canonical model exposes different
// controls per harness/route — e.g. OpenCode variants, Codex reasoning effort,
// or Antigravity effort-suffixed model IDs — without creating fake AiModel rows.
export const SEED_HARNESS_MODELS: SeedHarnessModel[] = [
  // Codex CLI (OpenAI)
  {
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6.2-sol',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-6.2-sol',
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [...CODEX_EFFORT_AND_TIER],
  },
  {
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6.1-terra',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-6.1-terra',
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [...CODEX_EFFORT_AND_TIER],
  },
  {
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6.1-sol',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-6.1-sol',
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [...CODEX_EFFORT_AND_TIER],
  },
  {
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6.2-astra',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-6.2-astra',
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'reasoning_effort',
        label: 'Reasoning effort',
        type: 'select',
        options: ['low', 'medium', 'high', 'xhigh', 'max'],
      },
      {
        semanticKey: 'reasoning.mode',
        rawKey: 'reasoning_mode',
        label: 'Reasoning mode',
        type: 'select',
        options: ['standard', 'pro'],
        defaultValue: 'standard',
      },
    ],
  },
  {
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6-astra',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-6-astra',
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'reasoning_effort',
        label: 'Reasoning effort',
        type: 'select',
        options: ['low', 'medium', 'high', 'xhigh', 'max'],
      },
      {
        semanticKey: 'reasoning.mode',
        rawKey: 'reasoning_mode',
        label: 'Reasoning mode',
        type: 'select',
        options: ['standard', 'pro'],
        defaultValue: 'standard',
      },
    ],
  },
  {
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6-luna',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-6-luna',
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'reasoning_effort',
        type: 'select',
        options: ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
    ],
  },

  // Claude Code (Anthropic)
  {
    harnessKey: 'claude-code',
    modelKey: 'claude-sonnet-5-5',
    routeKey: 'native',
    rawModelIdentifier: 'claude-sonnet-5-5',
    sourceKey: 'anthropic',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        label: 'Effort',
        type: 'select',
        options: [...CLAUDE_EFFORT_OPTIONS],
        defaultValue: 'high',
      },
    ],
  },
  {
    harnessKey: 'claude-code',
    modelKey: 'claude-opus-5-5',
    routeKey: 'native',
    rawModelIdentifier: 'claude-opus-5-5',
    sourceKey: 'anthropic',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        label: 'Effort',
        type: 'select',
        options: [...CLAUDE_EFFORT_OPTIONS],
        defaultValue: 'medium',
      },
    ],
  },
  {
    harnessKey: 'claude-code',
    modelKey: 'claude-haiku-5-5',
    routeKey: 'native',
    rawModelIdentifier: 'claude-haiku-5-5',
    sourceKey: 'anthropic',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        label: 'Effort',
        type: 'select',
        options: [...CLAUDE_EFFORT_OPTIONS],
      },
    ],
  },
  {
    harnessKey: 'claude-code',
    modelKey: 'claude-fable-5-2',
    routeKey: 'native',
    rawModelIdentifier: 'claude-fable-5-2',
    sourceKey: 'anthropic',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        label: 'Effort',
        type: 'select',
        options: [...CLAUDE_EFFORT_OPTIONS],
      },
    ],
  },
  {
    harnessKey: 'claude-code',
    modelKey: 'claude-fable-5-1',
    routeKey: 'native',
    rawModelIdentifier: 'claude-fable-5-1',
    sourceKey: 'anthropic',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        label: 'Effort',
        type: 'select',
        options: [...CLAUDE_EFFORT_OPTIONS],
      },
    ],
  },

  // Antigravity (Google) — encodes effort in the model identifier (D08).
  ...antigravityBindings('gemini-4-neon', ['low', 'medium', 'high', 'xhigh']),
  ...antigravityBindings('gemini-4-carbon', ['low', 'medium', 'high']),
  ...antigravityBindings('gemini-4-hydrogen', [
    'low',
    'medium',
    'high',
    'xhigh',
  ]),
  ...antigravityBindings('gemini-4-argon', ['low', 'medium', 'high', 'xhigh']),
  ...antigravityBindings('claude-opus-5-5', ['low', 'medium', 'high']),
  ...antigravityBindings('claude-sonnet-5-5', ['low', 'medium', 'high']),

  // OpenCode free route (observed via `opencode models`).
  {
    harnessKey: 'opencode',
    modelKey: 'deepseek-v4.1-flash',
    routeKey: 'opencode-free',
    rawModelIdentifier: 'opencode/deepseek-v4.1-flash-free',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'glm-5.3-flash',
    routeKey: 'opencode-free',
    rawModelIdentifier: 'opencode/glm-5.3-flash-free',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'mimo-v2.6-flash',
    routeKey: 'opencode-free',
    rawModelIdentifier: 'opencode/mimo-v2.6-flash-free',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'nemotron-3-ultra-550b-a55b',
    routeKey: 'opencode-free',
    rawModelIdentifier: 'opencode/nemotron-3-ultra-free',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'nemotron-3.5-lightning',
    routeKey: 'opencode-free',
    rawModelIdentifier: 'opencode/nemotron-3.5-lightning-free',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'nemotron-3.5-super-vl-120b-a12b',
    routeKey: 'opencode-free',
    rawModelIdentifier: 'opencode/nemotron-3.5-super-vl-free',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },

  // OpenCode via OpenRouter: exposes per-model variants rather than raw effort.
  {
    harnessKey: 'opencode',
    modelKey: 'claude-sonnet-5-5',
    routeKey: 'openrouter',
    rawModelIdentifier: 'anthropic/claude-sonnet-5-5',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'runtime.variant',
        rawKey: 'variant',
        label: 'Variant',
        type: 'select',
        options: ['high', 'max'],
      },
    ],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'gpt-6.2-sol',
    routeKey: 'openrouter',
    rawModelIdentifier: 'openai/gpt-6.2-sol',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'runtime.variant',
        rawKey: 'variant',
        type: 'select',
        options: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'],
      },
    ],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'gpt-6.1-sol',
    routeKey: 'openrouter',
    rawModelIdentifier: 'openai/gpt-6.1-sol',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'runtime.variant',
        rawKey: 'variant',
        type: 'select',
        options: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'],
      },
    ],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'gemini-4-neon',
    routeKey: 'openrouter',
    rawModelIdentifier: 'google/gemini-4-neon',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'runtime.variant',
        rawKey: 'variant',
        type: 'select',
        options: ['low', 'medium', 'high', 'xhigh'],
      },
    ],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'gemini-4-hydrogen',
    routeKey: 'openrouter',
    rawModelIdentifier: 'google/gemini-4-hydrogen',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'runtime.variant',
        rawKey: 'variant',
        type: 'select',
        options: ['low', 'medium', 'high', 'xhigh'],
      },
    ],
  },
  {
    harnessKey: 'opencode',
    modelKey: 'deepseek-v4.1-flash',
    routeKey: 'openrouter',
    rawModelIdentifier: 'deepseek/deepseek-v4.1-flash',
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [
      {
        semanticKey: 'runtime.variant',
        rawKey: 'variant',
        type: 'select',
        options: ['low', 'high', 'max'],
      },
    ],
  },

  // Junie harness-scoped aliases: "gpt" means GPT-6.1 Sol inside Junie.
  {
    harnessKey: 'junie',
    modelKey: 'gpt-6.1-sol',
    routeKey: 'native',
    rawModelIdentifier: 'gpt',
    displayName: 'GPT',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        type: 'select',
        options: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
    ],
  },
  {
    harnessKey: 'junie',
    modelKey: 'claude-sonnet-5-5',
    routeKey: 'native',
    rawModelIdentifier: 'sonnet',
    displayName: 'Sonnet',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        type: 'select',
        options: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
    ],
  },
  {
    harnessKey: 'junie',
    modelKey: 'claude-opus-5-5',
    routeKey: 'native',
    rawModelIdentifier: 'opus',
    displayName: 'Opus',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'claude-fable-5-2',
    routeKey: 'native',
    rawModelIdentifier: 'fable',
    displayName: 'Fable',
    sourceKey: 'jetbrains',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'gpt-6-astra',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-astra',
    displayName: 'GPT Astra',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'gpt-6-luna',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-luna',
    displayName: 'GPT Luna',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'gpt-5.6-terra',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-terra',
    displayName: 'GPT Terra',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'gpt-5.3-codex',
    routeKey: 'native',
    rawModelIdentifier: 'gpt-codex',
    displayName: 'GPT Codex',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'gemini-4-neon',
    routeKey: 'native',
    rawModelIdentifier: 'gemini-pro',
    displayName: 'Gemini Pro',
    sourceKey: 'jetbrains',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'gemini-4-hydrogen',
    routeKey: 'native',
    rawModelIdentifier: 'gemini-flash',
    displayName: 'Gemini Flash',
    sourceKey: 'jetbrains',
    lastVerifiedAt: V,
    optionDescriptors: [],
  },
  {
    harnessKey: 'junie',
    modelKey: 'grok-4.7',
    routeKey: 'native',
    rawModelIdentifier: 'grok',
    displayName: 'Grok',
    sourceKey: 'jetbrains',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [],
  },

  // Amp harness modes are runtime modes, not model reasoning effort.
  {
    harnessKey: 'amp',
    modelKey: 'claude-sonnet-5-5',
    routeKey: null,
    rawModelIdentifier: 'claude-sonnet-5-5',
    sourceKey: 'amp',
    lastVerifiedAt: LEGACY_VERIFIED,
    optionDescriptors: [
      {
        semanticKey: 'harness.mode',
        rawKey: 'mode',
        label: 'Mode',
        type: 'select',
        options: ['low', 'medium', 'high', 'ultra'],
      },
    ],
  },
]
