import type { SeedPlan, SeedPlanFamily } from './types.js'

const OPENCODE_GO_FAMILIES: SeedPlanFamily[] = [
  {
    familyKey: 'kimi',
    notes: 'Kimi K3, Kimi K3.1 Pro listed on opencode.ai/go.',
  },
  {
    familyKey: 'gemini',
    notes:
      'Gemini 4 Argon, Gemini Decision 1, and Gemini Embedding 2 listed on opencode.ai/go and opencode.ai/docs/go/.',
  },
  {
    familyKey: 'qwen',
    notes:
      'Qwen3.8 Max, Qwen4 Max, Qwen3.7 Plus, Qwen3.8 Flash, and Qwen3 Embedding 8B listed on opencode.ai/go and opencode.ai/docs/go/.',
  },
  {
    familyKey: 'grok',
    notes: 'Grok 4.7 listed on opencode.ai/go.',
  },
  {
    familyKey: 'glm',
    notes: 'GLM-5.4, GLM-5.3, and GLM-5.3-Flash listed on opencode.ai/go.',
  },
  {
    familyKey: 'step',
    notes: 'Step 5 listed on opencode.ai/go.',
  },
  {
    familyKey: 'minimax',
    notes:
      'MiniMax M4, MiniMax-M3, and MiniMax M3.1 Flash listed on opencode.ai/go.',
  },
  {
    familyKey: 'deepseek',
    notes:
      'DeepSeek V4 Pro and DeepSeek V4.1 Flash listed on opencode.ai/go (requires Global regions in Settings > Privacy).',
  },
  {
    familyKey: 'hy',
    notes: 'Hy4, Hy4 preview, Hy4 flash, and Hy3 listed on opencode.ai/go.',
  },
  {
    familyKey: 'gpt-luna',
    notes:
      'GPT-5.6 Luna, GPT-6 Luna, and GPT 6 Luna Decision listed on opencode.ai/go and opencode.ai/docs/go/.',
  },
  {
    familyKey: 'mimo',
    notes: 'MiMo-V2.6-Pro and MiMo-V2.6-Flash listed on opencode.ai/go.',
  },
  {
    familyKey: 'claude-haiku',
    notes: 'Claude Haiku 5.5 listed on opencode.ai/go.',
  },
  {
    familyKey: 'longcat',
    notes:
      'LongCat-2.5 listed on opencode.ai/go (requires Global regions in Settings > Privacy).',
  },
  {
    familyKey: 'muse',
    notes:
      'Muse Spark 1.2 Contributor and Muse Spark 1.3 Contributor listed on opencode.ai/go (opt-in paid training endpoints).',
  },
]

/**
 * Shared AI subscription and credit plans seeded as reference data (D12).
 *
 * Every price, quota bucket, and included model family was checked against the
 * vendor's own public pricing page on `checkedAt`. Values not published on the
 * vendor's page are left null or omitted and documented in `notes`.
 */
export const SEED_PLANS: SeedPlan[] = [
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-pro',
    name: 'Claude Pro',
    aliases: ['Pro'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
      {
        amount: '200',
        currency: 'USD',
        period: 'year',
        billing: 'annual',
        basis: 'plan',
        label: 'Annual ($17/month, $200 billed up front)',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes:
          'More usage than Free, every 5 hours and every week* (*Usage limits apply. How fast you reach a limit depends on the model you use, how long your chats are, and how large your files are.)',
      },
      {
        key: 'weekly',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes: 'More usage than Free, every 5 hours and every week*',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Opus listed as Yes on Pro in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Sonnet listed as Yes on Pro in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Haiku listed as Yes on Pro in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-fable',
        notes: 'Fable, paid with usage credits.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-06',
    notes:
      'Data training, opt-out, zero-retention terms, and numeric message counts are not stated on claude.com/pricing.',
  },
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-max-5x',
    name: 'Claude Max 5x',
    aliases: ['Claude Max', 'Max', 'Max 5x'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '100',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes: '5x Pro usage every 5 hours and every week*',
      },
      {
        key: 'weekly',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes: '5x Pro usage every 5 hours and every week*',
      },
      {
        key: 'weekly_fable',
        kind: 'rolling',
        unit: 'percent',
        windowMinutes: 10080,
        scope: 'model_family',
        poolKey: 'weekly',
        notes:
          'Fable included, up to half your weekly limit (50% of weekly limits*)',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '$100 a month in API credits to build on the Claude Platform',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Opus listed as Yes on Max in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Sonnet listed as Yes on Max in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Haiku listed as Yes on Max in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Fable included, up to half your weekly limit (50% of weekly limits*).',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-06',
    notes:
      'Displayed as "Max" ($100 Per month, Monthly billing only; no annual plan) on claude.com/pricing as of 2026-12-06. Data training, opt-out, zero-retention terms, and exact message counts are not stated on the pricing page.',
  },
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-max-20x',
    name: 'Claude Max 20x',
    aliases: ['Claude Ultra', 'Ultra', 'Max 20x'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '200',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'weekly',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '10x Pro usage every week*; No 5-hour limit for verified accounts',
      },
      {
        key: 'weekly_fable',
        kind: 'rolling',
        unit: 'percent',
        windowMinutes: 10080,
        scope: 'model_family',
        poolKey: 'weekly',
        notes:
          'Fable included, up to half your weekly limit (50% of weekly limits*)',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '$200 a month in API credits, up from $100 on Max',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Opus listed as Yes on Ultra in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Sonnet listed as Yes on Ultra in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Haiku listed as Yes on Ultra in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Fable included, up to half your weekly limit (50% of weekly limits*).',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-06',
    notes:
      'Displayed as "Ultra" ($200 Per month, Monthly billing only; no annual plan) on claude.com/pricing as of 2026-12-06, replacing the former Max 20x label. Data training, opt-out, zero-retention terms, and exact message counts are not stated on the pricing page.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-plus',
    name: 'ChatGPT Plus',
    aliases: ['Plus'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'everyday_text_chats',
        kind: 'unlimited',
        unit: 'messages',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Everyday text chats: Unlimited* (*Usage must be reasonable and comply with our policies).',
      },
      {
        key: 'expanded_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Expanded messages and uploads; Expanded Codex usage; Limits apply.',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes: 'GPT-6.1 Sol, GPT-6 Sol, and GPT-5.6 Sol listed as Yes on Plus.',
      },
      {
        familyKey: 'gpt-astra',
        notes: 'GPT-6 Astra listed as Yes on Plus.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'GPT-6 Luna and GPT-5.6 Luna listed as Yes on Plus.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'GPT-5.6 Terra listed as Yes on Plus.',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-6, GPT-6.2 reasoning, GPT-5 Thinking Mini, and legacy models.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://chatgpt.com/pricing/',
    checkedAt: '2026-12-06',
    notes:
      'No annual billing option listed for individual Plus. Exact numeric rolling limits and data-training defaults are not stated on chatgpt.com/pricing/.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-pro',
    name: 'ChatGPT Pro',
    aliases: ['Pro', 'ChatGPT Pro 100', 'ChatGPT Pro 200', 'ChatGPT Pro 500'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '100',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Pro 100 (Monthly)',
      },
      {
        amount: '200',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Pro 200 (Monthly)',
      },
      {
        amount: '500',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Pro 500 (Monthly)',
      },
    ],
    buckets: [
      {
        key: 'everyday_text_chats',
        kind: 'unlimited',
        unit: 'messages',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Everyday text chats: Unlimited* (*Usage must be reasonable and comply with our policies).',
      },
      {
        key: 'pro_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Your choice of 3 usage tiers; Longer ChatGPT and Codex sessions; Expanded GPT-6.1 Sol, GPT-6 Astra, GPT-6 Sol, GPT-6 Luna; Unlimited* GPT-5.6 Sol, GPT-5.6 Terra, GPT-5.6 Luna, GPT-5 Thinking Mini.',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'Expanded GPT-6.1 Sol and GPT-6 Sol; Unlimited* GPT-5.6 Sol; GPT-5.6 Sol Pro included on Pro.',
      },
      {
        familyKey: 'gpt-astra',
        notes: 'Pro reasoning powered by GPT-6 Astra (Expanded on Pro).',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'Expanded GPT-6 Luna; Unlimited* GPT-5.6 Luna.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'Unlimited* GPT-5.6 Terra.',
      },
      {
        familyKey: 'gpt',
        notes: 'GPT-6, Unlimited* GPT-5 Thinking Mini, and legacy models.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://chatgpt.com/pricing/',
    checkedAt: '2026-12-06',
    notes:
      'ChatGPT Pro offers 3 monthly usage tiers ($100, $200, $500/month; no annual billing listed). Exact numeric rolling limits and data-training defaults are not stated on chatgpt.com/pricing/.',
  },
  {
    providerKey: 'google',
    modelDeveloperKey: 'google',
    key: 'google-ai-pro',
    name: 'Google AI Pro',
    aliases: ['AI Pro'],
    kind: 'bundled',
    status: 'active',
    prices: [
      {
        amount: '19.99',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
      {
        amount: '199.99',
        currency: 'USD',
        period: 'year',
        billing: 'annual',
        basis: 'plan',
        label: 'Annual',
      },
    ],
    buckets: [
      {
        key: 'gemini_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Expanded access to Gemini; Expanded rate limits in Google Antigravity.',
      },
      {
        key: 'colab_compute',
        kind: 'allowance',
        unit: 'compute_units',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '200 compute units per month (Google Colab).',
      },
      {
        key: 'cloud_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '$10 monthly credits (Google Developer Program).',
      },
    ],
    families: [
      {
        familyKey: 'gemini',
        notes:
          'Includes Gemini 4 Neon, Gemini 4 Hydrogen, and Gemini in Google apps and Google Antigravity.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://one.google.com/intl/en_us/about/google-ai-plans/',
    checkedAt: '2026-12-06',
    notes:
      'Bundles 5 TB cloud storage and YouTube Premium Lite (in select countries). Exact per-window Gemini request caps and data-training defaults are not stated on the plans page.',
  },
  {
    providerKey: 'google',
    modelDeveloperKey: 'google',
    key: 'google-ai-ultra',
    name: 'Google AI Ultra',
    aliases: ['AI Ultra', 'Google AI Ultra 5x', 'Google AI Ultra 20x'],
    kind: 'bundled',
    status: 'active',
    prices: [
      {
        amount: '99.99',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Ultra 5x (Monthly)',
      },
      {
        amount: '199.99',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Ultra 20x (Monthly)',
      },
    ],
    buckets: [
      {
        key: 'gemini_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          '5x higher usage limits in Gemini than Pro plan (Ultra 5x) or 20x (Ultra 20x); Higher rate limits in Google Antigravity.',
      },
      {
        key: 'colab_compute',
        kind: 'allowance',
        unit: 'compute_units',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '2,000 compute units per month (Google Colab).',
      },
      {
        key: 'cloud_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '$40 monthly credits on Ultra 5x (up to $100 monthly credits on Ultra 20x) via Google Developer Program.',
      },
    ],
    families: [
      {
        familyKey: 'gemini',
        notes:
          'Includes Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Hydrogen, and Gemini Omni Flash.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://one.google.com/intl/en_us/about/google-ai-plans/',
    checkedAt: '2026-12-06',
    notes:
      'Ultra plans are billed monthly only ("$99.99/mo - Ultra plans are billed monthly only"; Ultra 20x at $199.99/mo). Exact per-window Gemini request caps and data-training defaults are not stated on the plans page.',
  },
  {
    providerKey: 'github-copilot',
    modelDeveloperKey: null,
    key: 'github-copilot-pro',
    name: 'GitHub Copilot Pro',
    aliases: ['Copilot Pro'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '10',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'code_completions',
        kind: 'unlimited',
        unit: 'completions',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes: 'Unlimited code completion and next edit suggestions.',
      },
      {
        key: 'ai_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '$15 monthly total credits for Pro ($10 per month base credits + $5 per month flex allotment).',
      },
    ],
    families: [
      {
        familyKey: 'claude-haiku',
        notes: 'Anthropic Claude Haiku 4.5, 5.5 listed in Models in Copilot.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Anthropic Claude Sonnet 4, 4.6, 5, 5.5 listed in Models in Copilot.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Anthropic Claude Fable 5, 5.1, 5.2 listed in Models in Copilot.',
      },
      {
        familyKey: 'gpt',
        notes:
          'OpenAI GPT-5 mini, GPT-5.2, GPT-5.4, GPT-5.5 listed in Models in Copilot.',
      },
      {
        familyKey: 'gpt-sol',
        notes: 'OpenAI GPT-5.6 Sol, GPT-6 Sol, GPT-6.1 Sol, GPT-6.2 Sol.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'OpenAI GPT-5.6 Luna, GPT-6 Luna.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'OpenAI GPT-6.1 Terra.',
      },
      {
        familyKey: 'gpt-astra',
        notes: 'OpenAI GPT-6 Astra, GPT-6.2 Astra.',
      },
      {
        familyKey: 'gemini',
        notes:
          'Google Gemini 3.7 Flash, 3.8 Flash, 4 Argon, 4 Carbon, 4 Hydrogen, 4 Neon.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://github.com/features/copilot/plans',
    checkedAt: '2026-12-06',
    notes:
      'Annual billing price is not listed on github.com/features/copilot/plans. Zero-retention availability for individual Pro is not stated on the plans page. FAQ states individual subscribers can opt out of AI model training.',
  },
  {
    providerKey: 'github-copilot',
    modelDeveloperKey: null,
    key: 'github-copilot-pro-plus',
    name: 'GitHub Copilot Pro+',
    aliases: ['Copilot Pro+', 'GitHub Copilot Pro Plus'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '39',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'code_completions',
        kind: 'unlimited',
        unit: 'completions',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes: 'Unlimited code completion and next edit suggestions.',
      },
      {
        key: 'ai_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '$70 monthly total credits for Pro+ ($39 per month base credits + $31 per month flex allotment; 4x+ included usage than Pro).',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes: 'Access to premium models, including Opus (Claude Opus 5.5).',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Anthropic Claude Sonnet 4, 4.6, 5, 5.5 listed in Models in Copilot.',
      },
      {
        familyKey: 'claude-haiku',
        notes: 'Anthropic Claude Haiku 4.5, 5.5 listed in Models in Copilot.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Anthropic Claude Fable 5, 5.1, 5.2 listed in Models in Copilot.',
      },
      {
        familyKey: 'gpt',
        notes:
          'OpenAI GPT-5 mini, GPT-5.2, GPT-5.4, GPT-5.5 listed in Models in Copilot.',
      },
      {
        familyKey: 'gpt-sol',
        notes: 'OpenAI GPT-5.6 Sol, GPT-6 Sol, GPT-6.1 Sol, GPT-6.2 Sol.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'OpenAI GPT-5.6 Luna, GPT-6 Luna.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'OpenAI GPT-6.1 Terra.',
      },
      {
        familyKey: 'gpt-astra',
        notes: 'OpenAI GPT-6 Astra, GPT-6.2 Astra.',
      },
      {
        familyKey: 'gemini',
        notes:
          'Google Gemini 3.7 Flash, 3.8 Flash, 4 Argon, 4 Carbon, 4 Hydrogen, 4 Neon.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://github.com/features/copilot/plans',
    checkedAt: '2026-12-06',
    notes:
      'Annual billing price is not listed on github.com/features/copilot/plans. Zero-retention availability for individual Pro+ is not stated on the plans page. FAQ states individual subscribers can opt out of AI model training.',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-pro',
    name: 'Cursor Pro',
    aliases: ['Pro'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'model_usage_pool',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          'Monthly model usage pool ($20 baseline frontier model allowance evaluated at API pricing plus unlimited Tab completions and Auto-model access).',
      },
    ],
    families: [
      {
        familyKey: 'claude',
        notes: 'Third-party frontier models accessed through the usage pool.',
      },
      {
        familyKey: 'gpt',
        notes: 'Third-party frontier models accessed through the usage pool.',
      },
      {
        familyKey: 'gemini',
        notes: 'Third-party frontier models accessed through the usage pool.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://cursor.com/pricing',
    checkedAt: '2026-12-06',
    notes:
      'Direct HTTP fetch to cursor.com/pricing returned HTTP 403; $20/mo price and usage pool verified via cursor.com search results. Annual discount price, exact per-model limits, and data-training defaults were not directly readable and are left null or omitted.',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-ultra',
    name: 'Cursor Ultra',
    aliases: ['Ultra'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '200',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'model_usage_pool',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '20x usage limits of Pro with expanded frontier model credit pool and priority access.',
      },
    ],
    families: [
      {
        familyKey: 'claude',
        notes: 'Third-party frontier models accessed through the usage pool.',
      },
      {
        familyKey: 'gpt',
        notes: 'Third-party frontier models accessed through the usage pool.',
      },
      {
        familyKey: 'gemini',
        notes: 'Third-party frontier models accessed through the usage pool.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://cursor.com/pricing',
    checkedAt: '2026-12-06',
    notes:
      'Direct HTTP fetch to cursor.com/pricing returned HTTP 403; $200/mo price and 20x usage pool verified via cursor.com search results. Annual discount price, exact per-model limits, and data-training defaults were not directly readable and are left null or omitted.',
  },
  {
    providerKey: 'openrouter',
    modelDeveloperKey: null,
    key: 'openrouter-credits',
    name: 'OpenRouter Credits',
    aliases: ['OpenRouter Standard', 'OpenRouter Pay-as-you-go'],
    kind: 'credits',
    status: 'active',
    prices: [],
    buckets: [
      {
        key: 'paid_models',
        kind: 'unlimited',
        unit: 'requests',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'OpenRouter sets no plan-based rate limit on paid models. Limits on paid models come from the provider.',
      },
      {
        key: 'free_models_daily',
        kind: 'fixed',
        unit: 'requests',
        windowMinutes: 1440,
        scope: 'account',
        poolKey: null,
        notes:
          'Free models are capped at 20 requests per minute and 50 per day, rising to 1,000 per day once your account has bought at least $10 of credits.',
      },
      {
        key: 'byok_allowance',
        kind: 'allowance',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          'Standard and Business include $25,000 of list-price inference per month through BYOK with no OpenRouter fee; above the allowance, 5% deducted from credits.',
      },
    ],
    families: [],
    trainsOnInputsByDefault: false,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://openrouter.ai/pricing',
    checkedAt: '2026-12-06',
    notes:
      'Pay-as-you-go prepaid credits with no fixed subscription price, no minimums, and no annual plan; Standard charges a 5.5% platform fee on credit purchases (8% on Business). Pricing page states "700+ models" across "100+ providers" without enumerating individual model families, so families is left empty.',
  },
  {
    providerKey: 'opencode',
    modelDeveloperKey: null,
    key: 'opencode-go',
    name: 'OpenCode Go',
    aliases: ['Go'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '10',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'percent',
        windowMinutes: 300,
        scope: 'account',
        poolKey: 'monthly',
        notes:
          'The 5-hour limit is 20% of your monthly allowance. The window starts when you first use your allowance and lasts five hours.',
      },
      {
        key: 'weekly',
        kind: 'fixed',
        unit: 'percent',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: 'monthly',
        notes:
          'The weekly limit is 50% of your monthly allowance. It resets on Monday at 00:00 UTC.',
      },
      {
        key: 'monthly',
        kind: 'allowance',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          'The paid models you use on Go share one allowance. Your monthly allowance resets when a new paid period starts. Published per-model monthly limits on Go range from $15 to $200 ($10 on decision and embedding models).',
      },
    ],
    families: OPENCODE_GO_FAMILIES,
    trainsOnInputsByDefault: false,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://opencode.ai/docs/go/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($10/month); no annual plan listed. Covers the subscribing member and the workspace API keys. By default, paid endpoints that train on request data are blocked and many models have 0-day retention (some retain 30-55 days; contributor models require opt-in).',
  },
  {
    providerKey: 'opencode',
    modelDeveloperKey: null,
    key: 'opencode-go-plus',
    name: 'OpenCode Go Plus',
    aliases: ['Go Plus'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '40',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'percent',
        windowMinutes: 300,
        scope: 'account',
        poolKey: 'monthly',
        notes:
          'The 5-hour limit is 20% of your monthly allowance. The window starts when you first use your allowance and lasts five hours.',
      },
      {
        key: 'weekly',
        kind: 'fixed',
        unit: 'percent',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: 'monthly',
        notes:
          'The weekly limit is 50% of your monthly allowance. It resets on Monday at 00:00 UTC.',
      },
      {
        key: 'monthly',
        kind: 'allowance',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          'The paid models you use on Go share one allowance. Your monthly allowance resets when a new paid period starts. Published per-model monthly limits on Go Plus range from $60 to $400 ($40 on decision and embedding models).',
      },
    ],
    families: OPENCODE_GO_FAMILIES,
    trainsOnInputsByDefault: false,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://opencode.ai/docs/go/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($40/month); no annual plan listed. Covers the subscribing member and the workspace API keys. By default, paid endpoints that train on request data are blocked and many models have 0-day retention (some retain 30-55 days; contributor models require opt-in).',
  },
  {
    providerKey: 'opencode',
    modelDeveloperKey: null,
    key: 'opencode-go-teams',
    name: 'OpenCode Go Teams',
    aliases: ['Go Teams'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per member (2-member minimum, $40/month)',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'percent',
        windowMinutes: 300,
        scope: 'seat',
        poolKey: 'monthly',
        notes:
          'The 5-hour limit is 20% of your monthly allowance. The window starts when you first use your allowance and lasts five hours.',
      },
      {
        key: 'weekly',
        kind: 'fixed',
        unit: 'percent',
        windowMinutes: 10080,
        scope: 'seat',
        poolKey: 'monthly',
        notes:
          'The weekly limit is 50% of your monthly allowance. It resets on Monday at 00:00 UTC.',
      },
      {
        key: 'monthly',
        kind: 'allowance',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'seat',
        poolKey: null,
        notes:
          'On Go Teams, each member has their own allowance across models. Every member gets their own limits, $5/month higher than Go on every model ($15 on decision and embedding models).',
      },
    ],
    families: OPENCODE_GO_FAMILIES,
    trainsOnInputsByDefault: false,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://opencode.ai/docs/go/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($20/member/month, 2-member minimum, $40/month); no annual plan listed. Covers every member of the workspace (service accounts are not covered) and starts with Extra Usage on. By default, paid endpoints that train on request data are blocked and many models have 0-day retention (some retain 30-55 days; contributor models require opt-in).',
  },
]
