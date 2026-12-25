import type { SeedHarnessModelInput as SeedHarnessModel } from './types.js'

const V = '2026-12-07'

const STANDARD_FIVE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const SIX_EFFORTS_WITH_NONE = [
  'none',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const
const FOUR_EFFORTS_NO_XHIGH = ['low', 'medium', 'high', 'max'] as const
type HarnessOptionDescriptor = NonNullable<
  SeedHarnessModel['optionDescriptors']
>[number]

const FOUR_EFFORTS_NO_MAX = ['low', 'medium', 'high', 'xhigh'] as const
const THREE_EFFORTS = ['low', 'medium', 'high'] as const

const CODEX_FAST_SERVICE_TIER = {
  semanticKey: 'service-tier',
  rawKey: 'service_tier',
  label: 'Service tier',
  type: 'select',
  options: ['standard', 'priority'],
} as const satisfies HarnessOptionDescriptor

const CODEX_ULTRAFAST_SERVICE_TIER = {
  semanticKey: 'service-tier',
  rawKey: 'service_tier',
  label: 'Service tier',
  type: 'select',
  options: ['standard', 'priority', 'ultrafast'],
} as const satisfies HarnessOptionDescriptor

function effortDescriptor(
  rawKey: string,
  options: readonly string[],
  defaultValue?: string,
  label = 'Effort'
): HarnessOptionDescriptor {
  return {
    semanticKey: 'reasoning.effort',
    rawKey,
    label,
    type: 'select',
    options: [...options],
    ...(defaultValue ? { defaultValue } : {}),
  }
}

function variantDescriptor(
  options: readonly string[]
): HarnessOptionDescriptor {
  return {
    semanticKey: 'runtime.variant',
    rawKey: 'variant',
    label: 'Variant',
    type: 'select',
    options: [...options],
  }
}

function codexBinding(
  modelKey: string,
  options: readonly string[],
  serviceTier: HarnessOptionDescriptor,
  defaultEffort?: string
): SeedHarnessModel {
  return {
    harnessKey: 'codex-cli',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier: modelKey,
    sourceKey: 'openai',
    lastVerifiedAt: V,
    optionDescriptors: [
      effortDescriptor(
        'reasoning_effort',
        options,
        defaultEffort,
        'Reasoning effort'
      ),
      serviceTier,
    ],
  }
}

// A Codex model served through the Vercel AI Gateway rather than OpenAI. The
// gateway takes no Codex service tier, so only reasoning effort is offered.
function codexGatewayBinding(
  modelKey: string,
  rawModelIdentifier: string,
  displayName: string,
  efforts: readonly string[]
): SeedHarnessModel {
  return {
    harnessKey: 'codex-cli',
    modelKey,
    routeKey: 'vercel-ai-gateway',
    rawModelIdentifier,
    displayName,
    sourceKey: 'vercel-ai-gateway',
    lastVerifiedAt: V,
    optionDescriptors: [
      effortDescriptor(
        'reasoning_effort',
        efforts,
        undefined,
        'Reasoning effort'
      ),
    ],
  }
}

function claudeCodeBinding(
  modelKey: string,
  efforts?: { options: readonly string[]; defaultValue?: string }
): SeedHarnessModel {
  return {
    harnessKey: 'claude-code',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier: modelKey,
    sourceKey: 'anthropic',
    lastVerifiedAt: V,
    optionDescriptors: efforts
      ? [effortDescriptor('effort', efforts.options, efforts.defaultValue)]
      : [],
  }
}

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

function grokBuildBinding(
  modelKey: string,
  efforts: readonly string[],
  rawModelIdentifier = modelKey
): SeedHarnessModel {
  return {
    harnessKey: 'grok-build',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier,
    sourceKey: 'xai',
    lastVerifiedAt: V,
    optionDescriptors: [effortDescriptor('effort', efforts, 'high')],
  }
}

function cursorBinding(
  modelKey: string,
  efforts?: { options: readonly string[]; defaultValue?: string },
  rawModelIdentifier = modelKey
): SeedHarnessModel {
  return {
    harnessKey: 'cursor',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier,
    sourceKey: 'cursor',
    lastVerifiedAt: V,
    optionDescriptors: efforts
      ? [effortDescriptor('effort', efforts.options, efforts.defaultValue)]
      : [],
  }
}

function copilotBinding(
  modelKey: string,
  efforts?: readonly string[]
): SeedHarnessModel {
  return {
    harnessKey: 'github-copilot',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier: modelKey,
    sourceKey: 'github-copilot',
    lastVerifiedAt: V,
    optionDescriptors: efforts
      ? [
          effortDescriptor(
            'reasoning_effort',
            efforts,
            undefined,
            'Reasoning effort'
          ),
        ]
      : [],
  }
}

function opencodeFreeBinding(
  modelKey: string,
  rawModelIdentifier: string
): SeedHarnessModel {
  return {
    harnessKey: 'opencode',
    modelKey,
    routeKey: 'opencode-free',
    rawModelIdentifier,
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [],
  }
}

function opencodeOpenRouterBinding(
  modelKey: string,
  rawModelIdentifier: string,
  variants: readonly string[]
): SeedHarnessModel {
  return {
    harnessKey: 'opencode',
    modelKey,
    routeKey: 'openrouter',
    rawModelIdentifier,
    sourceKey: 'opencode',
    lastVerifiedAt: V,
    optionDescriptors: [variantDescriptor(variants)],
  }
}

function clinePassBinding(
  modelKey: string,
  rawModelIdentifier: string
): SeedHarnessModel {
  return {
    harnessKey: 'cline',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier,
    sourceKey: 'cline',
    lastVerifiedAt: V,
    optionDescriptors: [],
  }
}

function junieAliasBinding(
  modelKey: string,
  rawModelIdentifier: string,
  displayName: string,
  efforts?: readonly string[]
): SeedHarnessModel {
  return {
    harnessKey: 'junie',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier,
    displayName,
    sourceKey: 'jetbrains',
    lastVerifiedAt: V,
    optionDescriptors: efforts ? [effortDescriptor('effort', efforts)] : [],
  }
}

function ampBinding(
  modelKey: string,
  rawModelIdentifier: string,
  efforts: readonly string[],
  defaultEffort?: string
): SeedHarnessModel {
  return {
    harnessKey: 'amp',
    modelKey,
    routeKey: null,
    rawModelIdentifier,
    sourceKey: 'amp',
    lastVerifiedAt: V,
    optionDescriptors: [effortDescriptor('effort', efforts, defaultEffort)],
  }
}

// Harness-specific model exposure. The same canonical model exposes different
// controls per harness/route — e.g. OpenCode variants, Codex reasoning effort,
// or Antigravity effort-suffixed model IDs — without creating fake AiModel rows.
// Verified against each harness's public model docs (research/harness-sources.md).
export const SEED_HARNESS_MODELS: SeedHarnessModel[] = [
  // Codex CLI (OpenAI) — learn.chatgpt.com/docs/models & speed
  codexBinding(
    'gpt-6.2-astra',
    STANDARD_FIVE_EFFORTS,
    CODEX_ULTRAFAST_SERVICE_TIER
  ),
  codexBinding(
    'gpt-6.2-sol',
    STANDARD_FIVE_EFFORTS,
    CODEX_ULTRAFAST_SERVICE_TIER
  ),
  codexBinding(
    'gpt-6-astra',
    STANDARD_FIVE_EFFORTS,
    CODEX_ULTRAFAST_SERVICE_TIER,
    'low'
  ),
  codexBinding(
    'gpt-6.1-sol',
    STANDARD_FIVE_EFFORTS,
    CODEX_ULTRAFAST_SERVICE_TIER
  ),
  codexBinding('gpt-6.1-terra', STANDARD_FIVE_EFFORTS, CODEX_FAST_SERVICE_TIER),
  codexBinding('gpt-6-sol', STANDARD_FIVE_EFFORTS, CODEX_FAST_SERVICE_TIER),
  codexBinding('gpt-6-luna', SIX_EFFORTS_WITH_NONE, CODEX_FAST_SERVICE_TIER),
  codexGatewayBinding(
    'deepseek-v4.1-flash',
    'deepseek/deepseek-v4.1-flash',
    'DeepSeek V4.1 Flash',
    ['none', 'low', 'high', 'max']
  ),

  // Claude Code (Anthropic) — code.claude.com/docs/en/model-config
  claudeCodeBinding('claude-sonnet-5-6', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  claudeCodeBinding('claude-opus-5-6', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  claudeCodeBinding('claude-sonnet-5-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  claudeCodeBinding('claude-opus-5-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  claudeCodeBinding('claude-haiku-5-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  claudeCodeBinding('claude-fable-5-2', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  claudeCodeBinding('claude-fable-5-1', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-fable-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-opus-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-sonnet-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-opus-4-8', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-opus-4-7', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'xhigh',
  }),
  claudeCodeBinding('claude-opus-4-6', {
    options: FOUR_EFFORTS_NO_XHIGH,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-sonnet-4-6', {
    options: FOUR_EFFORTS_NO_XHIGH,
    defaultValue: 'high',
  }),
  claudeCodeBinding('claude-haiku-4-5'),

  // Antigravity (Google) — antigravity.google/docs/models (effort in model ID, D08)
  ...antigravityBindings('gemini-4-neon', FOUR_EFFORTS_NO_MAX),
  ...antigravityBindings('gemini-4-carbon', THREE_EFFORTS),
  ...antigravityBindings('gemini-4-hydrogen', FOUR_EFFORTS_NO_MAX),
  ...antigravityBindings('gemini-4-argon', THREE_EFFORTS),
  ...antigravityBindings('gemini-3.8-flash', THREE_EFFORTS),
  ...antigravityBindings('gemini-3.7-flash', THREE_EFFORTS),
  ...antigravityBindings('gemini-3.6-flash', THREE_EFFORTS),
  ...antigravityBindings('gemini-3.1-pro-preview', ['low', 'high']),
  ...antigravityBindings('claude-opus-5-6', THREE_EFFORTS),
  ...antigravityBindings('claude-sonnet-5-6', THREE_EFFORTS),
  ...antigravityBindings('claude-opus-5-5', THREE_EFFORTS),
  ...antigravityBindings('claude-sonnet-5-5', THREE_EFFORTS),

  // Cursor / Grok Build — cursor.com/docs/models -> docs.grok.com/build/agents-window/models-and-pricing
  cursorBinding('grok-4.7', {
    options: FOUR_EFFORTS_NO_MAX,
    defaultValue: 'high',
  }),
  cursorBinding('grok-4.6', {
    options: FOUR_EFFORTS_NO_MAX,
    defaultValue: 'high',
  }),
  cursorBinding('grok-4.5', {
    options: THREE_EFFORTS,
    defaultValue: 'high',
  }),
  cursorBinding('claude-fable-5-2', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  cursorBinding('claude-haiku-5-5', {
    options: STANDARD_FIVE_EFFORTS,
  }),
  cursorBinding('claude-opus-5-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  cursorBinding('claude-sonnet-5-5', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'high',
  }),
  cursorBinding('gemini-3.1-pro-preview', undefined, 'gemini-3.1-pro'),
  cursorBinding('gemini-3.8-flash', {
    options: THREE_EFFORTS,
    defaultValue: 'high',
  }),
  cursorBinding('gemini-4-argon', {
    options: ['minimal', 'low', 'medium', 'high'],
    defaultValue: 'medium',
  }),
  cursorBinding('gemini-4-carbon', {
    options: THREE_EFFORTS,
    defaultValue: 'medium',
  }),
  cursorBinding('gemini-4-hydrogen', {
    options: FOUR_EFFORTS_NO_MAX,
    defaultValue: 'high',
  }),
  cursorBinding('gemini-4-neon'),
  cursorBinding('gpt-6-astra', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  cursorBinding('gpt-6-luna', {
    options: SIX_EFFORTS_WITH_NONE,
    defaultValue: 'medium',
  }),
  cursorBinding('gpt-6-sol', {
    options: SIX_EFFORTS_WITH_NONE,
    defaultValue: 'medium',
  }),
  cursorBinding('gpt-6.1-sol', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  cursorBinding('gpt-6.1-terra', {
    options: SIX_EFFORTS_WITH_NONE,
    defaultValue: 'medium',
  }),
  cursorBinding('gpt-6.2-astra', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  cursorBinding('gpt-6.2-sol', {
    options: STANDARD_FIVE_EFFORTS,
    defaultValue: 'medium',
  }),
  cursorBinding('muse-wonder-1.0', {
    options: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
    defaultValue: 'high',
  }),

  // Grok Build — `grok models` (https://docs.x.ai/build/cli/reference)
  grokBuildBinding('grok-4.7', FOUR_EFFORTS_NO_MAX),
  // Grok Build lists this id. models.dev has no such model, so the binding
  // points at grok-4.7 the way cursorBinding does. No price or limit.
  grokBuildBinding('grok-4.7', FOUR_EFFORTS_NO_MAX, 'grok-4.7-build-fast'),
  grokBuildBinding('grok-4.6', FOUR_EFFORTS_NO_MAX),
  grokBuildBinding('grok-4.5', THREE_EFFORTS),

  // GitHub Copilot — docs.github.com/en/copilot/reference/ai-models/supported-models
  copilotBinding('gpt-5.3-codex', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-5.4-nano'),
  copilotBinding('gpt-5.6-luna', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-5.6-sol', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6-astra', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6-luna', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6-sol', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6.1-sol', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6.1-terra', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6.2-astra', FOUR_EFFORTS_NO_MAX),
  copilotBinding('gpt-6.2-sol', FOUR_EFFORTS_NO_MAX),
  copilotBinding('claude-fable-5', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-fable-5-1', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-fable-5-2', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-haiku-4-5'),
  copilotBinding('claude-haiku-5-5', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-opus-4-8', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-opus-5-5', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-sonnet-4-6', FOUR_EFFORTS_NO_XHIGH),
  copilotBinding('claude-sonnet-5', STANDARD_FIVE_EFFORTS),
  copilotBinding('claude-sonnet-5-5', STANDARD_FIVE_EFFORTS),
  copilotBinding('gemini-3.8-flash'),
  copilotBinding('gemini-4-argon'),
  copilotBinding('gemini-4-carbon'),
  copilotBinding('gemini-4-hydrogen'),
  copilotBinding('gemini-4-neon'),
  copilotBinding('mai-code-1.1-flash'),
  copilotBinding('mai-code-2', FOUR_EFFORTS_NO_MAX),
  copilotBinding('mai-code-2-flash', FOUR_EFFORTS_NO_MAX),
  copilotBinding('kimi-k3', FOUR_EFFORTS_NO_MAX),
  copilotBinding('grok-4.5'),
  copilotBinding('grok-4.6'),
  copilotBinding('grok-4.7'),

  // OpenCode free route — opencode.ai/docs/console/models & /inference/v1/models
  opencodeFreeBinding(
    'deepseek-v4.1-flash',
    'opencode/deepseek-v4.1-flash-free'
  ),
  opencodeFreeBinding('flint', 'opencode/flint-40b-free'),
  opencodeFreeBinding('hy4-flash', 'opencode/hy4-flash-free'),
  opencodeFreeBinding('mimo-v2.6-flash', 'opencode/mimo-v2.6-flash-free'),
  opencodeFreeBinding(
    'nemotron-3.5-lightning',
    'opencode/nemotron-3.5-lightning-free'
  ),
  opencodeFreeBinding(
    'nemotron-3.5-super-vl-120b-a12b',
    'opencode/nemotron-3.5-super-vl-free'
  ),
  opencodeFreeBinding('subq-savant-1.4', 'opencode/subq-savant-1.4-free'),

  // OpenCode via OpenRouter — opencode.ai/docs/models (#variant from models.dev)
  opencodeOpenRouterBinding(
    'claude-sonnet-5-5',
    'anthropic/claude-sonnet-5.5',
    STANDARD_FIVE_EFFORTS
  ),
  opencodeOpenRouterBinding(
    'claude-opus-5-5',
    'anthropic/claude-opus-5.5',
    STANDARD_FIVE_EFFORTS
  ),
  opencodeOpenRouterBinding(
    'gpt-6.2-sol',
    'openai/gpt-6.2-sol',
    STANDARD_FIVE_EFFORTS
  ),
  opencodeOpenRouterBinding(
    'gpt-6.1-sol',
    'openai/gpt-6.1-sol',
    STANDARD_FIVE_EFFORTS
  ),
  opencodeOpenRouterBinding(
    'gpt-6.2-astra',
    'openai/gpt-6.2-astra',
    STANDARD_FIVE_EFFORTS
  ),
  opencodeOpenRouterBinding(
    'gemini-4-neon',
    'google/gemini-4-neon',
    FOUR_EFFORTS_NO_MAX
  ),
  opencodeOpenRouterBinding(
    'gemini-4-hydrogen',
    'google/gemini-4-hydrogen',
    FOUR_EFFORTS_NO_MAX
  ),
  opencodeOpenRouterBinding(
    'deepseek-v4.1-flash',
    'deepseek/deepseek-v4.1-flash',
    ['none', 'low', 'high', 'max']
  ),

  // Cline (ClinePass curated coding models) — docs.cline.bot/getting-started/clinepass
  clinePassBinding(
    'deepseek-v4.1-flash-1017',
    'cline-pass/deepseek-v4.1-flash-1017'
  ),
  clinePassBinding('deepseek-v4.1-flash', 'cline-pass/deepseek-v4.1-flash'),
  clinePassBinding('deepseek-v4-pro', 'cline-pass/deepseek-v4-pro'),
  clinePassBinding('glm-5.3-flash', 'cline-pass/glm-5.3-flash'),
  clinePassBinding('glm-5.3', 'cline-pass/glm-5.3'),
  clinePassBinding('kimi-k3.1-pro', 'cline-pass/kimi-k3.1-pro'),
  clinePassBinding('kimi-k3', 'cline-pass/kimi-k3'),
  clinePassBinding('muse-spark-1.3', 'cline-pass/muse-spark-1.3-contributor'),
  clinePassBinding('MiniMax-M3.1-Flash', 'cline-pass/minimax-m3.1-flash'),
  clinePassBinding('MiniMax-M3', 'cline-pass/minimax-m3'),
  clinePassBinding('mimo-v2.6-pro', 'cline-pass/mimo-v2.6-pro'),
  clinePassBinding('mimo-v2.6-flash', 'cline-pass/mimo-v2.6-flash'),
  clinePassBinding('qwen3.7-max', 'cline-pass/qwen3.7-max'),
  clinePassBinding('qwen3.7-plus', 'cline-pass/qwen3.7-plus'),
  clinePassBinding('qwen3.8-max', 'cline-pass/qwen3.8-max'),

  // Junie harness-scoped aliases — junie.jetbrains.com/docs/junie-cli-model-selection.html
  junieAliasBinding('gpt-6.1-sol', 'gpt', 'GPT', [
    'minimal',
    'low',
    'medium',
    'high',
    'xhigh',
    'max',
  ]),
  junieAliasBinding('gpt-6.1-sol', 'gpt-sol', 'GPT Sol', [
    'minimal',
    'low',
    'medium',
    'high',
    'xhigh',
    'max',
  ]),
  junieAliasBinding('claude-sonnet-5-5', 'sonnet', 'Sonnet', [
    'minimal',
    'low',
    'medium',
    'high',
    'xhigh',
    'max',
  ]),
  junieAliasBinding('claude-opus-5-5', 'opus', 'Opus'),
  junieAliasBinding('claude-fable-5-1', 'fable', 'Fable'),
  junieAliasBinding('gpt-6-astra', 'gpt-astra', 'GPT Astra'),
  junieAliasBinding('gpt-6-luna', 'gpt-luna', 'GPT Luna'),
  junieAliasBinding('gpt-5.6-terra', 'gpt-terra', 'GPT Terra'),
  junieAliasBinding('gpt-5.3-codex', 'gpt-codex', 'GPT Codex'),
  junieAliasBinding('gemini-3.1-pro-preview', 'gemini-pro', 'Gemini Pro'),
  junieAliasBinding('gemini-3.8-flash', 'gemini-flash', 'Gemini Flash'),
  junieAliasBinding('grok-4.7', 'grok', 'Grok'),

  // Amp Model Selector — ampcode.com/docs/markdown/model-selector & ampcode.com/models
  ampBinding(
    'claude-opus-5-5',
    'anthropic/claude-opus-5-5',
    STANDARD_FIVE_EFFORTS,
    'medium'
  ),
  ampBinding(
    'claude-sonnet-5-5',
    'anthropic/claude-sonnet-5-5',
    STANDARD_FIVE_EFFORTS,
    'medium'
  ),
  ampBinding(
    'gpt-6-astra',
    'openai/gpt-6-astra',
    STANDARD_FIVE_EFFORTS,
    'medium'
  ),
  ampBinding(
    'gpt-6.1-sol',
    'openai/gpt-6.1-sol',
    STANDARD_FIVE_EFFORTS,
    'medium'
  ),
  ampBinding(
    'glm-5.3-flash',
    'zhipuai/glm-5.3-flash',
    ['low', 'high', 'max'],
    'high'
  ),
]
