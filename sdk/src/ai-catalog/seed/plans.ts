import type { SeedPlan, SeedPlanFamily } from './types.js'

const OPENCODE_GO_FAMILIES: SeedPlanFamily[] = [
  {
    familyKey: 'kimi',
    notes: 'Kimi K3 and Kimi K3.1 Pro listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'gemini',
    notes:
      'Gemini 4 Argon, Gemini Decision 1, and Gemini Embedding 2 listed on opencode.ai/console/go and opencode.ai/docs/console/go/.',
  },
  {
    familyKey: 'qwen',
    notes:
      'Qwen3.8 Max, Qwen4 Max, Qwen3.7 Plus, Qwen3.8 Flash, and Qwen3 Embedding 8B listed on opencode.ai/console/go and opencode.ai/docs/console/go/.',
  },
  {
    familyKey: 'grok',
    notes: 'Grok 4.7 listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'glm',
    notes:
      'GLM-5.4, GLM-5.3, and GLM-5.3-Flash listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'step',
    notes: 'Step 5 listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'minimax',
    notes:
      'MiniMax M4, MiniMax-M3, and MiniMax M3.1 Flash listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'deepseek',
    notes:
      'DeepSeek V4 Pro and DeepSeek V4.1 Flash 1017 listed on opencode.ai/console/go (requires Global regions in Settings > Privacy).',
  },
  {
    familyKey: 'hy',
    notes: 'Hy4 and Hy4 flash listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'gpt-luna',
    notes:
      'GPT-5.6 Luna, GPT-6 Luna, and GPT 6 Luna Decision listed on opencode.ai/console/go and opencode.ai/docs/console/go/.',
  },
  {
    familyKey: 'mimo',
    notes:
      'MiMo-V2.6-Pro and MiMo-V2.6-Flash listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'claude-haiku',
    notes: 'Claude Haiku 5.5 listed on opencode.ai/console/go.',
  },
  {
    familyKey: 'longcat',
    notes:
      'LongCat-2.5 listed on opencode.ai/console/go (requires Global regions in Settings > Privacy).',
  },
  {
    familyKey: 'muse',
    notes:
      'Muse Spark 1.2 Contributor and Muse Spark 1.3 Contributor listed on opencode.ai/console/go (opt-in paid training endpoints).',
  },
]

function buildCursorThirdPartyFamilies(billingNote: string): SeedPlanFamily[] {
  return [
    {
      familyKey: 'grok',
      notes:
        'Included first-party weekly pool covers Grok 4.7, Grok 4.6, and Grok 4.5 (alongside Composer 2.5).',
    },
    {
      familyKey: 'claude-fable',
      notes: `Claude Fable 5.2 (${billingNote}; requires data retention approval with Privacy Mode).`,
    },
    {
      familyKey: 'claude-haiku',
      notes: `Claude Haiku 5.5 (${billingNote}).`,
    },
    {
      familyKey: 'claude-opus',
      notes: `Claude Opus 5.5 (${billingNote}).`,
    },
    {
      familyKey: 'claude-sonnet',
      notes: `Claude Sonnet 5.5 (${billingNote}).`,
    },
    {
      familyKey: 'gemini',
      notes: `Gemini 3.1 Pro, 3.8 Flash, 4 Argon, 4 Carbon, 4 Hydrogen, and 4 Neon (${billingNote}).`,
    },
    {
      familyKey: 'gpt-astra',
      notes: `GPT-6 Astra and GPT-6.2 Astra (${billingNote}).`,
    },
    {
      familyKey: 'gpt-luna',
      notes: `GPT-6 Luna (${billingNote}).`,
    },
    {
      familyKey: 'gpt-sol',
      notes: `GPT-6 Sol, GPT-6.1 Sol, and GPT-6.2 Sol (${billingNote}).`,
    },
    {
      familyKey: 'gpt-terra',
      notes: `GPT-6.1 Terra (${billingNote}).`,
    },
    {
      familyKey: 'muse',
      notes: `Muse Wonder (${billingNote}).`,
    },
  ]
}

const CURSOR_INDIVIDUAL_PAID_FAMILIES: SeedPlanFamily[] =
  buildCursorThirdPartyFamilies(
    'third-party model billed at API list price from prepaid credit; not in weekly pool'
  )

const CURSOR_TEAMS_FAMILIES: SeedPlanFamily[] = buildCursorThirdPartyFamilies(
  'third-party model billed at API list price plus $0.25/M Grok Build Token Rate on eligible models from team prepaid balance; not in weekly pool'
)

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
          '1x (More usage than Free, every 5 hours and every week*; at least 5x more usage per 5-hour session than Free. *Usage limits apply. How fast you reach a limit depends on the model you use, how long your chats are, and how large your files are.)',
      },
      {
        key: 'weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '1x (More usage than Free, every 5 hours and every week*; weekly limits reset at a fixed time each week assigned to your account.)',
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
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Monthly ($20/month) and annual ($17/month, $200 billed up front). Model training is listed as Opt-out on claude.com/pricing; default training state, zero-retention terms, and fixed message counts are not stated on the pricing page.',
  },
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-max',
    name: 'Claude Max',
    aliases: ['Max', 'Max 5x', 'Claude Max 5x'],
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
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '5x Pro usage every 5 hours and every week*; weekly limits reset at a fixed time each week assigned to your account.',
      },
      {
        key: 'weekly_fable',
        kind: 'fixed',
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
        notes:
          '$100 a month in API credits to build on the Claude Platform (does not roll over; claimable after 7 days on the plan by linking a Claude Console organization).',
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
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Renamed from Max 5x to Max ($100/month, monthly billing only; no annual plan). Model training is listed as Opt-out on claude.com/pricing; default training state, zero-retention terms, and fixed message counts are not stated on the pricing page.',
  },
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-ultra',
    name: 'Claude Ultra',
    aliases: ['Ultra', 'Max 20x', 'Claude Max 20x'],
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
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '10x Pro usage every week*; No 5-hour limit for verified accounts (unverified accounts have a temporary 5-hour limit removed automatically once verified).',
      },
      {
        key: 'weekly_fable',
        kind: 'fixed',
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
        notes:
          '$200 a month in API credits, up from $100 on Max (does not roll over; claimable after 7 days on the plan by linking a Claude Console organization).',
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
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Renamed from Max 20x to Ultra ($200/month, monthly billing only; no annual plan). Verified Ultra accounts have no 5-hour limit; unverified accounts keep a temporary limit until automatically verified (support.claude.com/en/articles/17728952-what-is-the-ultra-plan). Model training is listed as Opt-out; default training state, zero-retention terms, and fixed message counts are not stated.',
  },
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-team-standard',
    name: 'Claude Team Standard',
    aliases: ['Claude Team', 'Team Standard', 'Claude Team Standard Seat'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '25',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per seat (2–150 seats)',
      },
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'annual',
        basis: 'seat',
        label: 'Annual per seat ($20/seat/month billed annually, 2–150 seats)',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'seat',
        poolKey: null,
        notes:
          '1.25x the Pro plan per-session usage allowance per member (more usage than Pro*).',
      },
      {
        key: 'weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'seat',
        poolKey: null,
        notes:
          'Per-member weekly usage limit across all models; resets at a fixed time each week assigned to the account.',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'organization',
        poolKey: null,
        notes:
          '$20 per Standard seat per month in Claude Platform API credits, pooled across all seats up to $500/month per organization.',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Opus listed as Yes on Team in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Sonnet listed as Yes on Team in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Haiku listed as Yes on Team in claude.com/pricing comparison table.',
      },
    ],
    trainsOnInputsByDefault: false,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Claude Team Standard seat for teams of 2 to 150 ($25/seat/month monthly or $20/seat/month billed annually; mix and match with Premium seats). Fable weekly inclusion is listed on Premium seats only. No model training on your content by default; zero-retention terms and fixed message counts are not stated on claude.com/pricing.',
  },
  {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-team-premium',
    name: 'Claude Team Premium',
    aliases: ['Team Premium', 'Claude Team Premium Seat'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '125',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per seat (2–150 seats)',
      },
      {
        amount: '100',
        currency: 'USD',
        period: 'month',
        billing: 'annual',
        basis: 'seat',
        label: 'Annual per seat ($100/seat/month billed annually, 2–150 seats)',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'seat',
        poolKey: null,
        notes:
          '5x more usage than Standard seats* (6.25x the Pro plan per-session usage allowance per member).',
      },
      {
        key: 'weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'seat',
        poolKey: null,
        notes:
          'Per-member weekly usage limit across all models (5x more usage than Standard seats*); resets at a fixed time each week.',
      },
      {
        key: 'weekly_fable',
        kind: 'fixed',
        unit: 'percent',
        windowMinutes: 10080,
        scope: 'model_family',
        poolKey: 'weekly',
        notes: 'Fable: 50% of weekly limits* on premium seats.',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'organization',
        poolKey: null,
        notes:
          '$100 per Premium seat per month in Claude Platform API credits, pooled across all seats up to $500/month per organization.',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Opus listed as Yes on Team in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Sonnet listed as Yes on Team in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Haiku listed as Yes on Team in claude.com/pricing comparison table.',
      },
      {
        familyKey: 'claude-fable',
        notes: 'Fable listed as 50% of weekly limits* on premium seats.',
      },
    ],
    trainsOnInputsByDefault: false,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Claude Team Premium seat for teams of 2 to 150 ($125/seat/month monthly or $100/seat/month billed annually; mix and match with Standard seats). No model training on your content by default; zero-retention terms and fixed message counts are not stated on claude.com/pricing.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-go',
    name: 'ChatGPT Go',
    aliases: ['Go'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '8',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly (US price; localized in some markets)',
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
          'Everyday text chats: Unlimited* (*Usage must be reasonable and comply with our policies; subject to abuse guardrails).',
      },
      {
        key: 'expanded_tools',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'More messages with tools, more uploads, more image creation, more voice chats, and limited Codex access; exact numeric caps not published on chatgpt.com/pricing/.',
      },
    ],
    families: [
      {
        familyKey: 'gpt-luna',
        notes:
          'GPT-6 Luna listed as Yes on Go on chatgpt.com/pricing/; GPT-5.6 Luna rolling out as default and powers Think per OpenAI Help Center. OpenAI notes GPT-5.6 Luna will remain available in ChatGPT Work and Codex after the Dec 23, 2026 retirement window described in Model Release Notes (subject to product/surface rules).',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'GPT-5.6 Terra: Limited access in Work and Codex on desktop on Go (per prior notes). OpenAI targeted Dec 23, 2026 to retire GPT-5.6 Terra in ChatGPT Work and Codex; workspaces with UAE inference residency were said to keep access for now (see OpenAI Model Release Notes, Nov 23, 2026). Verify current availability.',
      },
      {
        familyKey: 'gpt',
        notes:
          'Unlimited text chats with GPT-6; GPT-5 Thinking Mini listed as Yes on Go.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://chatgpt.com/pricing/',
    checkedAt: '2026-12-08',
    notes:
      'Monthly billing only ($8/month US price per learn.chatgpt.com/docs/pricing and openai.com/index/introducing-chatgpt-go/; no annual billing). This plan may include ads. Does not include GPT-5.6 Sol, GPT-6 Sol, GPT-6.1 Sol, GPT-6 Astra, or API credits. OpenAI may use conversations to improve models; opt-out available. Zero-retention terms are not stated. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work and Codex (GPT-5.6 Sol planned to remain via Daybreak Blue after; UAE inference residency workspaces said to keep GPT-5.6 Terra access for now). Confirm current behavior before relying on this entry.',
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
          'Everyday text chats: Unlimited* (*Usage must be reasonable and comply with our policies). Instant chat does not draw from the shared ChatGPT and Codex usage allowance.',
      },
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes:
          'Shared ChatGPT and Codex allowance (learn.chatgpt.com/docs/pricing estimates per 5-hour period: GPT-6.2 Astra 6-50, GPT-6.2 Sol 17-180, GPT-6 Astra 5-45, GPT-6.1 Sol 15-160, GPT-6.1 Terra 35-285, GPT-6 Sol 15-150, GPT-6 Luna 350-3,000 local messages; weekly limits may also apply).',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'GPT-6.1 Sol, GPT-6 Sol, and GPT-5.6 Sol listed as Yes on Plus (historical notes); GPT-6.2 Sol available in Work and Codex. OpenAI targeted Dec 23, 2026 to retire GPT-5.6 Sol in Chat and in ChatGPT Work/Codex contexts per Model Release Notes (Nov 23, 2026); GPT-5.6 Sol planned to remain available after via Daybreak Blue (verify current product UI).',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'GPT-6 Astra listed as Yes on Plus (and GPT-6.2 Astra available in Work and Codex).',
      },
      {
        familyKey: 'gpt-luna',
        notes:
          'GPT-6 Luna and GPT-5.6 Luna listed as Yes on Plus. OpenAI noted GPT-5.6 Luna will remain available in ChatGPT Work and Codex after the Dec 23, 2026 window (verify Chat availability).',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'GPT-5.6 Terra listed as Yes on Plus (historical); GPT-6.1 Terra available in Work and Codex. OpenAI targeted Dec 23, 2026 to retire GPT-5.6 Terra in ChatGPT Work and Codex; UAE inference residency workspaces said to keep access for now (Model Release Notes, Nov 23, 2026).',
      },
      {
        familyKey: 'gpt',
        notes:
          'Advanced reasoning models with GPT-6.2, GPT-6, Expanded GPT-5 Thinking Mini, and legacy models.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://chatgpt.com/pricing/',
    checkedAt: '2026-12-08',
    notes:
      'Monthly billing only ($20/month per help.openai.com/en/articles/6950777-what-is-chatgpt-plus and learn.chatgpt.com/docs/pricing; no annual billing). No monthly API credits included. OpenAI may use conversations to improve models; opt-out available. Zero-retention terms and fixed message counts are not stated. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work/Codex; GPT-5.6 Sol planned via Daybreak Blue after; UAE workspaces may retain GPT-5.6 Terra for now. Verify current plan entitlements.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-pro-100',
    name: 'ChatGPT Pro 100',
    aliases: ['Pro 100'],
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
          'Entry Pro tier with no 5-hour limit (learn.chatgpt.com/docs/pricing). Ultrafast not included. Weekly GPT-6 Pro and GPT-5.6 Sol Pro draw from one shared weekly allowance; exact numeric quotas are not published.',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '$100/month in OpenAI API credits (developers.openai.com/api/docs/guides/chatgpt-api-credits; unused credits expire each billing cycle; requires subscription at least 7 days old).',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'Expanded GPT-6.1 Sol and GPT-6 Sol; Unlimited* GPT-5.6 Sol; GPT-5.6 Sol Pro included; GPT-6.2 Sol in Work and Codex.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'Pro reasoning powered by GPT-6 Astra (Expanded on Pro); GPT-6.2 Astra in Work and Codex.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'Expanded GPT-6 Luna; Unlimited* GPT-5.6 Luna.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'Unlimited* GPT-5.6 Terra; GPT-6.1 Terra in Work and Codex.',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-6, GPT-6.2, Unlimited* GPT-5 Thinking Mini, and legacy models.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers',
    checkedAt: '2026-12-08',
    notes:
      'Monthly billing only ($100/month; no annual billing). Ultrafast is not included on Pro 100 and buying credits does not unlock it. OpenAI may use individual conversations to improve models; opt-out available. Exact numeric usage limits and zero-retention terms are not stated. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work/Codex (GPT-5.6 Luna said to remain in Work/Codex; GPT-5.6 Sol planned via Daybreak Blue after; UAE workspaces may retain GPT-5.6 Terra for now). Verify current entitlements.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-pro-200',
    name: 'ChatGPT Pro 200',
    aliases: ['Pro', 'ChatGPT Pro', 'Pro 200'],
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
          'More usage than Pro 100, with no 5-hour limit (learn.chatgpt.com/docs/pricing). Includes Ultrafast for GPT-6.2 Sol in Work and Codex only. Weekly GPT-6 Pro limit in Chat; exact numeric quotas are not published.',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '$200/month in OpenAI API credits (developers.openai.com/api/docs/guides/chatgpt-api-credits; unused credits expire each billing cycle; requires subscription at least 7 days old).',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'Expanded GPT-6.1 Sol and GPT-6 Sol; Unlimited* GPT-5.6 Sol (historical note); GPT-5.6 Sol Pro included; GPT-6.2 Sol (with Ultrafast in Codex) in Work and Codex. OpenAI targeted Dec 23, 2026 to retire GPT-5.6 Sol in Chat and in Work/Codex per Model Release Notes (Nov 23, 2026); planned via Daybreak Blue after (verify).',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'Pro reasoning powered by GPT-6 Astra (Expanded on Pro); GPT-6.2 Astra in Work and Codex.',
      },
      {
        familyKey: 'gpt-luna',
        notes:
          'Expanded GPT-6 Luna; Unlimited* GPT-5.6 Luna. OpenAI noted GPT-5.6 Luna remains available in Work and Codex after the Dec 23, 2026 window (verify).',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'Unlimited* GPT-5.6 Terra (historical); GPT-6.1 Terra in Work and Codex. OpenAI targeted Dec 23, 2026 to retire GPT-5.6 Terra in Work/Codex; UAE inference residency workspaces said to keep access for now (Model Release Notes, Nov 23, 2026).',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-6, GPT-6.2, Unlimited* GPT-5 Thinking Mini, and legacy models.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers',
    checkedAt: '2026-12-08',
    notes:
      'Monthly billing only ($200/month; no annual billing). Replaces the single chatgpt-pro entry. Ultrafast is included only for GPT-6.2 Sol in Work and Codex. OpenAI may use individual conversations to improve models; opt-out available. No numeric Plus multiplier, fixed quotas, or zero-retention terms stated on vendor pages. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work/Codex; Sol planned via Daybreak Blue after; UAE workspaces may retain GPT-5.6 Terra for now. Verify current entitlements.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-pro-500',
    name: 'ChatGPT Pro 500',
    aliases: ['Pro 500'],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '500',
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
        key: 'pro_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Highest included usage of the three Pro tiers, with no 5-hour limit (learn.chatgpt.com/docs/pricing). Includes Ultrafast (GPT-6 Astra Ultrafast and GPT-6.1 Sol Ultrafast at 8x included allowance rate; GPT-6.2 Astra/Sol Ultrafast at 6x). Exact numeric quotas are not published.',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '$500/month in OpenAI API credits (developers.openai.com/api/docs/guides/chatgpt-api-credits; unused credits expire each billing cycle; requires subscription at least 7 days old).',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'Expanded GPT-6.1 Sol (including Ultrafast) and GPT-6 Sol; Unlimited* GPT-5.6 Sol; GPT-5.6 Sol Pro included; GPT-6.2 Sol (including Ultrafast) in Work and Codex.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'Pro reasoning powered by GPT-6 Astra (Expanded, including GPT-6 Astra Ultrafast); GPT-6.2 Astra (including Ultrafast) in Work and Codex.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'Expanded GPT-6 Luna; Unlimited* GPT-5.6 Luna.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'Unlimited* GPT-5.6 Terra; GPT-6.1 Terra in Work and Codex.',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-6, GPT-6.2, Unlimited* GPT-5 Thinking Mini, and legacy models.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers',
    checkedAt: '2026-12-08',
    notes:
      'Monthly billing only ($500/month; no annual billing). Highest included usage among ChatGPT Pro tiers and includes full Ultrafast speed mode. OpenAI may use individual conversations to improve models; opt-out available. Exact numeric usage limits and zero-retention terms are not stated. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work/Codex (GPT-5.6 Luna said to remain in Work/Codex; GPT-5.6 Sol planned via Daybreak Blue after; UAE workspaces may retain GPT-5.6 Terra for now). Verify current entitlements.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-business-standard',
    name: 'ChatGPT Business Standard',
    aliases: [
      'ChatGPT Business',
      'ChatGPT Team',
      'Business Standard',
      'ChatGPT Business Standard Seat',
    ],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '25',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per seat (1–200 seats)',
      },
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'annual',
        basis: 'seat',
        label: 'Annual per seat ($20/seat/month billed annually, 1–200 seats)',
      },
    ],
    buckets: [
      {
        key: 'five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'seat',
        poolKey: null,
        notes:
          'Shared ChatGPT and Codex allowance (learn.chatgpt.com/docs/pricing estimates per 5-hour period: GPT-6.2 Astra 6-50, GPT-6.2 Sol 17-180, GPT-6 Astra 5-45, GPT-6.1 Sol 15-160, GPT-6.1 Terra 35-285, GPT-6 Sol 15-150, GPT-6 Luna 350-3,000 local messages; weekly limits may also apply).',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'organization',
        poolKey: null,
        notes:
          '$20 per paid Standard seat per month in OpenAI API credits, pooled and capped at $500/month per workspace ($6,000/year granted upfront on annual plans).',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'GPT-6.2 Sol, GPT-6.1 Sol, GPT-6 Sol, GPT-5.6 Sol, and GPT-5.6 Sol Pro included on Business.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'GPT-6 Pro (powered by GPT-6 Astra) and GPT-6.2 Astra included on Business.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'GPT-6 Luna and GPT-5.6 Luna included on Business.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'GPT-6.1 Terra and GPT-5.6 Terra included in Work and Codex.',
      },
      {
        familyKey: 'gpt',
        notes: 'GPT-6 and GPT-6.2 included on Business.',
      },
    ],
    trainsOnInputsByDefault: false,
    optOutAvailable: null,
    zeroRetentionAvailable: false,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://help.openai.com/en/articles/8792828-chatgpt-business-overview',
    checkedAt: '2026-12-08',
    notes:
      'ChatGPT Business Standard seat (renamed from ChatGPT Team; 1–200 seats; $25/user/month monthly or $20/user/month billed annually; mix and match with Premium seats). OpenAI does not train on Business workspace data by default; Zero Data Retention requires a contracted offering. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work/Codex (GPT-5.6 Luna said to remain in Work/Codex; GPT-5.6 Sol planned via Daybreak Blue after; UAE workspaces may retain GPT-5.6 Terra for now). Verify current entitlements.',
  },
  {
    providerKey: 'openai',
    modelDeveloperKey: 'openai',
    key: 'chatgpt-business-premium',
    name: 'ChatGPT Business Premium',
    aliases: ['Business Premium', 'ChatGPT Business Premium Seat'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '125',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per seat (1–200 seats)',
      },
      {
        amount: '100',
        currency: 'USD',
        period: 'month',
        billing: 'annual',
        basis: 'seat',
        label: 'Annual per seat ($100/seat/month billed annually, 1–200 seats)',
      },
    ],
    buckets: [
      {
        key: 'seat_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'seat',
        poolKey: null,
        notes:
          'Higher usage for ChatGPT Work and Codex than Standard seats, with no five-hour usage limit (help.openai.com/en/articles/8792828-chatgpt-business-overview). Shares included Pro-model allowance across GPT-6 Pro and GPT-5.6 Sol Pro; exact numeric quotas are not published.',
      },
      {
        key: 'api_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'organization',
        poolKey: null,
        notes:
          '$100 per paid Premium seat per month in OpenAI API credits, pooled and capped at $500/month per workspace ($6,000/year granted upfront on annual plans).',
      },
    ],
    families: [
      {
        familyKey: 'gpt-sol',
        notes:
          'GPT-6.2 Sol, GPT-6.1 Sol, GPT-6 Sol, GPT-5.6 Sol, and GPT-5.6 Sol Pro included on Business.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'GPT-6 Pro (powered by GPT-6 Astra) and GPT-6.2 Astra included on Business.',
      },
      {
        familyKey: 'gpt-luna',
        notes: 'GPT-6 Luna and GPT-5.6 Luna included on Business.',
      },
      {
        familyKey: 'gpt-terra',
        notes: 'GPT-6.1 Terra and GPT-5.6 Terra included in Work and Codex.',
      },
      {
        familyKey: 'gpt',
        notes: 'GPT-6 and GPT-6.2 included on Business.',
      },
    ],
    trainsOnInputsByDefault: false,
    optOutAvailable: null,
    zeroRetentionAvailable: false,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://help.openai.com/en/articles/8792828-chatgpt-business-overview',
    checkedAt: '2026-12-08',
    notes:
      'ChatGPT Business Premium seat (1–200 seats; $125/user/month monthly or $100/user/month billed annually; mix and match with Standard seats). No five-hour usage limit. OpenAI does not train on Business workspace data by default; Zero Data Retention requires a contracted offering. Time-sensitive (OpenAI Model Release Notes, Nov 23, 2026): targeted Dec 23, 2026 retirement of GPT-5.6 Sol in Chat and GPT-5.6 Sol/Terra in ChatGPT Work/Codex (GPT-5.6 Luna said to remain in Work/Codex; GPT-5.6 Sol planned via Daybreak Blue after; UAE workspaces may retain GPT-5.6 Terra for now). Verify current entitlements.',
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
        key: 'gemini_five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes:
          'Four times higher Gemini usage limits than non-AI plans; compute-based limits refresh every 5 hours until the weekly limit is reached (also refreshes every 5 hours in Google Antigravity).',
      },
      {
        key: 'gemini_weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          'Weekly usage limit in Gemini Apps (4x non-AI plans) and higher weekly rate limit in Google Antigravity; extendable with purchased Google AI credits.',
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
        notes: '$10 monthly credits (Google Developer Program premium).',
      },
      {
        key: 'flow_credits',
        kind: 'credits',
        unit: 'credits',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '1,000/mo Google Flow Credits (plus 10,000/mo Google Flow Music Credits).',
      },
    ],
    families: [
      {
        familyKey: 'gemini',
        notes:
          'Gemini 4 Neon and Gemini 4 Hydrogen in Gemini app (1M context window) and Google AI Studio; Gemini 4 Carbon, Gemini 4 Neon, and Gemini 4 Hydrogen in Google Antigravity; Gemini 4 Carbon in Google Search AI Mode; Gemini Omni Flash.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://one.google.com/intl/en_us/about/google-ai-plans/',
    checkedAt: '2026-12-07',
    notes:
      'Bundles 5 TB cloud storage, YouTube Premium Lite individual plan (select countries), Google Home Premium Standard, and Google Health Premium. Exact numeric request counts and data-training/zero-retention defaults are not stated on the plans or Gemini limits pages.',
  },
  {
    providerKey: 'google',
    modelDeveloperKey: 'google',
    key: 'google-ai-ultra-5x',
    name: 'Google AI Ultra 5x',
    aliases: ['AI Ultra 5x', 'Google AI Ultra', 'AI Ultra'],
    kind: 'bundled',
    status: 'active',
    prices: [
      {
        amount: '99.99',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly (Ultra plans are billed monthly only)',
      },
    ],
    buckets: [
      {
        key: 'gemini_five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes:
          '5x higher usage limits in Gemini than Pro plan; compute-based limits refresh every 5 hours until the weekly limit is reached (also refreshes every 5 hours in Google Antigravity with Higher agent requests).',
      },
      {
        key: 'gemini_weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          'Weekly usage limit in Gemini Apps (5x Pro plan) and highest-tier weekly rate limits in Google Antigravity; extendable with purchased Google AI credits.',
      },
      {
        key: 'colab_compute',
        kind: 'allowance',
        unit: 'compute_units',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '1,000 compute units per month (Google Colab).',
      },
      {
        key: 'cloud_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '$40 monthly credits (Google Developer Program premium).',
      },
      {
        key: 'flow_credits',
        kind: 'credits',
        unit: 'credits',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '10,000/mo Google Flow Credits (plus 30,000/mo Google Flow Music Credits).',
      },
    ],
    families: [
      {
        familyKey: 'gemini',
        notes:
          'Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Hydrogen, and Gemini Omni Flash across Gemini app (1M context window), Google Antigravity, and Google AI Studio.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://one.google.com/intl/en_us/about/google-ai-plans/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($99.99/mo; no annual plan). Bundles 20 TB cloud storage, YouTube Premium Family plan (select countries), Google Home Premium Advanced, Google Health Premium, and Project Genie. Exact numeric request counts and data-training/zero-retention defaults are not stated on the plans or Gemini limits pages.',
  },
  {
    providerKey: 'google',
    modelDeveloperKey: 'google',
    key: 'google-ai-ultra-20x',
    name: 'Google AI Ultra 20x',
    aliases: ['AI Ultra 20x'],
    kind: 'bundled',
    status: 'active',
    prices: [
      {
        amount: '199.99',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly (Ultra plans are billed monthly only)',
      },
    ],
    buckets: [
      {
        key: 'gemini_five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes:
          '20x higher usage limits in Gemini than Pro plan; compute-based limits refresh every 5 hours until the weekly limit is reached (also refreshes every 5 hours in Google Antigravity with Highest agent requests).',
      },
      {
        key: 'gemini_weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          'Weekly usage limit in Gemini Apps (20x Pro plan) and highest weekly rate limits in Google Antigravity; extendable with purchased Google AI credits.',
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
        notes: '$100 monthly credits (Google Developer Program premium).',
      },
      {
        key: 'flow_credits',
        kind: 'credits',
        unit: 'credits',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '25,000/mo Google Flow Credits (plus 30,000/mo Google Flow Music Credits).',
      },
    ],
    families: [
      {
        familyKey: 'gemini',
        notes:
          'Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Hydrogen, and Gemini Omni Flash across Gemini app (1M context window), Google Antigravity, and Google AI Studio.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://one.google.com/intl/en_us/about/google-ai-plans/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($199.99/mo; no annual plan). Bundles 30 TB cloud storage, YouTube Premium Family plan (select countries), Google Home Premium Advanced, Google Health Premium, and Project Genie. Exact numeric request counts and data-training/zero-retention defaults are not stated on the plans or Gemini limits pages.',
  },
  {
    providerKey: 'google',
    modelDeveloperKey: 'google',
    key: 'google-ai-plus',
    name: 'Google AI Plus',
    aliases: ['AI Plus', 'Google AI Premium', 'AI Premium'],
    kind: 'bundled',
    status: 'active',
    prices: [
      {
        amount: '4.99',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly (400 GB storage; US price)',
      },
    ],
    buckets: [
      {
        key: 'gemini_five_hour',
        kind: 'rolling',
        unit: 'usage',
        windowMinutes: 300,
        scope: 'account',
        poolKey: null,
        notes:
          'Two times higher Gemini usage limits than non-AI plans; compute-based limits refresh every 5 hours until the weekly limit is reached.',
      },
      {
        key: 'gemini_weekly',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          'Weekly usage limit in Gemini Apps (2x non-AI plans); in Google Antigravity, a meaningful quota refreshed weekly with Limited agent requests.',
      },
      {
        key: 'colab_compute',
        kind: 'allowance',
        unit: 'compute_units',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '50 compute units per month (Google Colab).',
      },
      {
        key: 'flow_credits',
        kind: 'credits',
        unit: 'credits',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          '200/mo Google Flow Credits (plus 3,000/mo Google Flow Music Credits).',
      },
    ],
    families: [
      {
        familyKey: 'gemini',
        notes:
          'Gemini 4 Hydrogen (128k context window in Gemini Apps) and Gemini Omni Flash; does not include Gemini 4 Neon or Gemini 4 Carbon.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://one.google.com/intl/en_us/about/google-ai-plans/',
    checkedAt: '2026-12-07',
    notes:
      'Renamed from Google AI Premium. US monthly price is $4.99/mo (400 GB storage; comparison table also lists a 2 TB option; annual US pricing is not stated on the plans page). No Google Cloud credits, YouTube Premium, Google Home Premium, or Google Health Premium included. Data-training and zero-retention defaults are not stated on the pages read.',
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
          '$15 monthly total credits for Pro ($10 base credits [1,000 AI credits] + $5 flex allotment [500 AI credits] = 1,500 AI credits at $0.01/credit; resets 00:00:00 UTC on the 1st of each calendar month).',
      },
    ],
    families: [
      {
        familyKey: 'claude-haiku',
        notes:
          'Claude Haiku 4.5 and Claude Haiku 5.5 listed as Included on Copilot Pro in GitHub Docs.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Claude Sonnet 4.6, Claude Sonnet 5, and Claude Sonnet 5.5 listed as Included on Copilot Pro in GitHub Docs.',
      },
      {
        familyKey: 'gemini',
        notes:
          'Gemini 3.8 Flash and Gemini 4 Hydrogen listed as Included on Copilot Pro in GitHub Docs (Argon, Carbon, and Neon require Pro+ or higher).',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-5.3-Codex listed as Included on Copilot Pro in GitHub Docs.',
      },
      {
        familyKey: 'gpt-luna',
        notes:
          'GPT-5.6 Luna and GPT-6 Luna listed as Included on Copilot Pro in GitHub Docs.',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'GPT-6.1 Terra listed as Included on Copilot Pro in GitHub Docs.',
      },
      {
        familyKey: 'grok',
        notes:
          'Grok 4.5, Grok 4.6, and Grok 4.7 listed as Included on Copilot Pro in GitHub Docs.',
      },
      {
        familyKey: 'kimi',
        notes: 'Kimi K3 listed as Included on Copilot Pro in GitHub Docs.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://github.com/features/copilot/plans',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing ($10/user/month; free for verified teachers and popular open-source maintainers; annual billing is not listed on github.com/features/copilot/plans). Also includes Microsoft MAI-Code-1.1-Flash, MAI Code 2, and MAI Code 2 Flash. Does not include Claude Opus, Claude Fable, GPT Sol, GPT Astra, or Gemini 4 Argon/Carbon/Neon. Individual subscribers may have interaction data used for model training; opt-out available at github.com/settings/copilot/features. Zero-retention terms for individual plans are not stated.',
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
          '$70 monthly total credits for Pro+ ($39 base credits [3,900 AI credits] + $31 flex allotment [3,100 AI credits] = 7,000 AI credits at $0.01/credit; 4x+ included usage than Pro; resets 00:00:00 UTC on the 1st of each calendar month).',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Claude Opus 4.8 and Claude Opus 5.5 listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Claude Sonnet 4.6, Claude Sonnet 5, and Claude Sonnet 5.5 listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Claude Haiku 4.5 and Claude Haiku 5.5 listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Claude Fable 5, 5.1, and 5.2 listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-5.3-Codex and GPT-5.4 nano (Codex VS Code extension) listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'gpt-sol',
        notes:
          'GPT-5.6 Sol, GPT-6 Sol, GPT-6.1 Sol, and GPT-6.2 Sol listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'gpt-luna',
        notes:
          'GPT-5.6 Luna and GPT-6 Luna listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'GPT-6.1 Terra listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'GPT-6 Astra and GPT-6.2 Astra listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'gemini',
        notes:
          'Gemini 3.8 Flash, Gemini 4 Argon, Gemini 4 Carbon, Gemini 4 Hydrogen, and Gemini 4 Neon listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'grok',
        notes:
          'Grok 4.5, Grok 4.6, and Grok 4.7 listed as Included on Copilot Pro+ in GitHub Docs.',
      },
      {
        familyKey: 'kimi',
        notes: 'Kimi K3 listed as Included on Copilot Pro+ in GitHub Docs.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://github.com/features/copilot/plans',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing ($39/user/month; annual billing is not listed on github.com/features/copilot/plans). Includes Copilot Fusion Standard, High, and Max, audit logs, and Microsoft MAI-Code-1.1-Flash, MAI Code 2, and MAI Code 2 Flash. Individual subscribers may have interaction data used for model training; opt-out available at github.com/settings/copilot/features. Zero-retention terms for individual plans are not stated.',
  },
  {
    providerKey: 'github-copilot',
    modelDeveloperKey: null,
    key: 'github-copilot-free',
    name: 'GitHub Copilot Free',
    aliases: ['Copilot Free'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '0',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Free',
      },
    ],
    buckets: [
      {
        key: 'code_completions',
        kind: 'fixed',
        unit: 'completions',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes: '2,000 completions per month.',
      },
      {
        key: 'ai_credits',
        kind: 'credits',
        unit: 'credits',
        windowMinutes: 43200,
        scope: 'account',
        poolKey: null,
        notes:
          'Limited chat and agent usage ("An allowance of GitHub AI Credits"; exact credit count is not published on github.com/features/copilot/plans or GitHub Docs; flex allotment and additional credit purchases are not included).',
      },
    ],
    families: [
      {
        familyKey: 'claude-haiku',
        notes:
          'Haiku 4.5 named on github.com/features/copilot/plans ("Access to Haiku 4.5, GPT-5 mini, and more"); GitHub Docs notes access to models on Free is through auto model selection only.',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-5 mini named on github.com/features/copilot/plans ("Access to Haiku 4.5, GPT-5 mini, and more"); GitHub Docs notes access to models on Free is through auto model selection only.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://github.com/features/copilot/plans',
    checkedAt: '2026-12-07',
    notes:
      'Free tier ($0, no credit card required) for individual developers without org/enterprise Copilot access. Includes Copilot CLI, Agent mode, MCP, and Copilot Fusion Standard; excludes Copilot in the cloud and paid credit top-ups. Individual subscribers may have interaction data used for model training; opt-out available. Zero-retention terms are not stated.',
  },
  {
    providerKey: 'github-copilot',
    modelDeveloperKey: null,
    key: 'github-copilot-max',
    name: 'GitHub Copilot Max',
    aliases: ['Copilot Max'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '100',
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
          '$200 monthly total credits for Max ($100 base credits [10,000 AI credits] + $100 flex allotment [10,000 AI credits] = 20,000 AI credits at $0.01/credit; 2.9x+ included usage than Pro+; resets 00:00:00 UTC on the 1st of each calendar month).',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Claude Opus 5.5 listed as Included on Copilot Max in GitHub Docs (Opus 4.8 not included).',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Claude Sonnet 5 and Claude Sonnet 5.5 listed as Included on Copilot Max in GitHub Docs (Sonnet 4.6 not included).',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Claude Haiku 4.5 and Claude Haiku 5.5 listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Claude Fable 5, 5.1, and 5.2 listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-5.3-Codex and GPT-5.4 nano listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'gpt-sol',
        notes:
          'GPT-5.6 Sol, GPT-6 Sol, GPT-6.1 Sol, and GPT-6.2 Sol listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'gpt-luna',
        notes:
          'GPT-5.6 Luna and GPT-6 Luna listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'GPT-6.1 Terra listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'GPT-6 Astra and GPT-6.2 Astra listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'gemini',
        notes:
          'Gemini 3.8 Flash, Gemini 4 Argon, Gemini 4 Carbon, Gemini 4 Hydrogen, and Gemini 4 Neon listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'grok',
        notes:
          'Grok 4.5, Grok 4.6, and Grok 4.7 listed as Included on Copilot Max in GitHub Docs.',
      },
      {
        familyKey: 'kimi',
        notes: 'Kimi K3 listed as Included on Copilot Max in GitHub Docs.',
      },
    ],
    trainsOnInputsByDefault: true,
    optOutAvailable: true,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://github.com/features/copilot/plans',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing ($100/user/month; annual billing is not listed). Everything in Pro+ plus priority access to new models and features, 2.9x+ included usage than Pro+, and Microsoft MAI-Code-1.1-Flash, MAI Code 2, and MAI Code 2 Flash. Individual plan; FAQ states individual subscribers may have interaction data used for training with opt-out at github.com/settings/copilot/features. Zero-retention terms are not stated.',
  },
  {
    providerKey: 'github-copilot',
    modelDeveloperKey: null,
    key: 'github-copilot-business',
    name: 'GitHub Copilot Business',
    aliases: ['Copilot Business'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '19',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per granted seat',
      },
    ],
    buckets: [
      {
        key: 'code_completions',
        kind: 'unlimited',
        unit: 'completions',
        windowMinutes: null,
        scope: 'seat',
        poolKey: null,
        notes:
          'Inline code completions and next edit suggestions are not billed in AI credits and remain unlimited.',
      },
      {
        key: 'ai_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'organization',
        poolKey: null,
        notes:
          '1,900 GitHub AI Credits ($19 USD at $0.01/credit) per granted seat per month, pooled at the organization/billing entity level; resets 00:00:00 UTC on the 1st of each calendar month. Additional metered usage at $0.01/credit is enabled by default unless disabled by admin.',
      },
    ],
    families: [
      {
        familyKey: 'claude-opus',
        notes:
          'Claude Opus 5.5 listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'claude-sonnet',
        notes:
          'Claude Sonnet 5 and Claude Sonnet 5.5 listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'claude-haiku',
        notes:
          'Claude Haiku 4.5 and Claude Haiku 5.5 listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'claude-fable',
        notes:
          'Claude Fable 5, 5.1, and 5.2 listed as Included on Copilot Business in GitHub Docs (requires admin enablement; Anthropic retains data by default unless ZDR exemption is approved).',
      },
      {
        familyKey: 'gpt',
        notes:
          'GPT-5.3-Codex listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'gpt-sol',
        notes:
          'GPT-5.6 Sol, GPT-6 Sol, GPT-6.1 Sol, and GPT-6.2 Sol listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'gpt-luna',
        notes:
          'GPT-5.6 Luna and GPT-6 Luna listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'gpt-terra',
        notes:
          'GPT-6.1 Terra listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'gpt-astra',
        notes:
          'GPT-6 Astra and GPT-6.2 Astra listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'gemini',
        notes:
          'Gemini 3.8 Flash, Gemini 4 Argon, Gemini 4 Carbon, Gemini 4 Hydrogen, and Gemini 4 Neon listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'grok',
        notes:
          'Grok 4.5, Grok 4.6, and Grok 4.7 listed as Included on Copilot Business in GitHub Docs.',
      },
      {
        familyKey: 'kimi',
        notes: 'Kimi K3 listed as Included on Copilot Business in GitHub Docs.',
      },
    ],
    trainsOnInputsByDefault: false,
    optOutAvailable: null,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://docs.github.com/en/copilot/get-started/plans',
    checkedAt: '2026-12-07',
    notes:
      'Organization plan ($19/granted seat/month; annual billing not listed). Includes centralized policy controls, content exclusion, audit logs, and Microsoft MAI-Code-1.1-Flash, MAI Code 2, and MAI Code 2 Flash. Governed by GitHub DPA (no model training on Business data; other Claude models operate under ZDR, with time-bound Fable ZDR exemption available on request through end of 2026).',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-premium',
    name: 'Grok Build Premium',
    aliases: [
      'Premium',
      'Cursor Premium',
      'Cursor Pro',
      'Pro',
      'The X Subscription Premium',
    ],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '30',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
      {
        amount: '300',
        currency: 'USD',
        period: 'year',
        billing: 'annual',
        basis: 'plan',
        label: 'Annual ($25/month, $300/year)',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '4x Plus weekly included usage pool for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5), shared across Grok Build (editor, TUI, Cloud Agents), Grok Bot, and Grok apps; refreshes weekly.',
      },
      {
        key: 'prepaid_credit',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Third-party models (Claude, GPT, Gemini, Muse) are not in the weekly pool and bill at API list price from the first request out of prepaid top-up credits; first-party usage beyond the weekly pool also draws from prepaid credits.',
      },
    ],
    families: CURSOR_INDIVIDUAL_PAID_FAMILIES,
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://docs.grok.com/build/agents-window/models-and-pricing',
    checkedAt: '2026-12-07',
    notes:
      'Cursor is now sold as Grok Build under The X Subscription (cursor.com/pricing returned HTTP 403; cursor.com/docs/account/pricing redirected to docs.grok.com). Replaces legacy Cursor Pro ($20/mo) for new customers. Adds Cloud Agents, Automations, Origin, Bugbot, Grok Bot, and X Premium benefits. Privacy Mode disables training and enables ZDR for most models (default training state when Privacy Mode is off is not stated).',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-ultra',
    name: 'Grok Build Ultra',
    aliases: ['Ultra', 'Cursor Ultra', 'The X Subscription Ultra'],
    kind: 'coding',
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
      {
        amount: '2000',
        currency: 'USD',
        period: 'year',
        billing: 'annual',
        basis: 'plan',
        label: 'Annual ($167/month, $2,000/year)',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '50x Plus weekly included usage pool for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5), shared across Grok Build (editor, TUI, Cloud Agents), Grok Bot, and Grok apps; refreshes weekly.',
      },
      {
        key: 'prepaid_credit',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Third-party models (Claude, GPT, Gemini, Muse) are not in the weekly pool and bill at API list price from the first request out of prepaid top-up credits; first-party usage beyond the weekly pool also draws from prepaid credits.',
      },
    ],
    families: CURSOR_INDIVIDUAL_PAID_FAMILIES,
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://docs.grok.com/build/agents-window/models-and-pricing',
    checkedAt: '2026-12-07',
    notes:
      'Top individual tier of Grok Build under The X Subscription (50x Plus weekly first-party pool, earliest access to new products and models, Grok Bot, and X Premium benefits). Replaces legacy Cursor Ultra ($200/mo two-pool plan) for new customers. Privacy Mode disables training and enables ZDR for most models (default training state when Privacy Mode is off is not stated).',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-free',
    name: 'Grok Build Free',
    aliases: [
      'Free',
      'Cursor Free',
      'Cursor Hobby',
      'Hobby',
      'The X Subscription Free',
    ],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '0',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Free',
      },
    ],
    buckets: [
      {
        key: 'included_usage',
        kind: 'usage',
        unit: 'usage',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Agent and Chat with limited usage; exact numeric limits are not published on docs.grok.com.',
      },
    ],
    families: [
      {
        familyKey: 'grok',
        notes:
          'Limited first-party Agent and Chat access; third-party models are not available on Free.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://docs.grok.com/build/agents-window/models-and-pricing',
    checkedAt: '2026-12-07',
    notes:
      'Free tier of Grok Build / The X Subscription (replaces legacy Cursor Hobby for new customers). Includes standard X and limited Agent/Chat usage; third-party models are not available. Privacy Mode is user-selectable (default training state when Privacy Mode is off is not stated).',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-plus',
    name: 'Grok Build Plus',
    aliases: ['Plus', 'Cursor Plus', 'The X Subscription Plus'],
    kind: 'coding',
    status: 'active',
    prices: [
      {
        amount: '8',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
      {
        amount: '80',
        currency: 'USD',
        period: 'year',
        billing: 'annual',
        basis: 'plan',
        label: 'Annual ($7/month, $80/year)',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          'Base weekly included usage pool for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5) at fixed settings (Fast off, medium effort, 256k context on Grok 4.7), shared across Grok and Grok Build; refreshes weekly.',
      },
    ],
    families: [
      {
        familyKey: 'grok',
        notes:
          'Grok 4.7 (256k context, medium effort, Fast off), Grok 4.6, and Grok 4.5 (alongside Composer 2.5). Third-party models are not available on Plus.',
      },
    ],
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://docs.grok.com/build/agents-window/models-and-pricing',
    checkedAt: '2026-12-07',
    notes:
      'Entry paid tier of Grok Build / The X Subscription ($8/mo or $80/yr). Includes Grok Chat, Voice, Imagine, Build, Grok API access, and X Premium benefits. Does not include Auto, Cloud Agents, Automations, Bugbot, Origin, Grok Bot, third-party models, or BYOK. Privacy Mode is user-selectable (default training state when Privacy Mode is off is not stated).',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-super',
    name: 'Grok Build Super',
    aliases: [
      'Super',
      'Cursor Super',
      'Cursor Pro+',
      'Pro+',
      'The X Subscription Super',
    ],
    kind: 'coding',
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
      {
        amount: '1000',
        currency: 'USD',
        period: 'year',
        billing: 'annual',
        basis: 'plan',
        label: 'Annual ($84/month, $1,000/year)',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'account',
        poolKey: null,
        notes:
          '15x Plus weekly included usage pool for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5), shared across Grok Build (editor, TUI, Cloud Agents), Grok Bot, and Grok apps; refreshes weekly.',
      },
      {
        key: 'prepaid_credit',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'account',
        poolKey: null,
        notes:
          'Third-party models (Claude, GPT, Gemini, Muse) are not in the weekly pool and bill at API list price from the first request out of prepaid top-up credits; first-party usage beyond the weekly pool also draws from prepaid credits.',
      },
    ],
    families: CURSOR_INDIVIDUAL_PAID_FAMILIES,
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://docs.grok.com/build/agents-window/models-and-pricing',
    checkedAt: '2026-12-07',
    notes:
      'Mid/high individual tier of Grok Build / The X Subscription ($100/mo or $1,000/yr; closest successor to legacy Cursor Pro+ $60/mo). Everything in Premium with 15x Plus weekly first-party usage and priority model access at peak times. Privacy Mode disables training and enables ZDR for most models (default training state when Privacy Mode is off is not stated).',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-teams-premium',
    name: 'Grok Build Teams Premium',
    aliases: ['Grok Build Teams Premium seat', 'Cursor Teams Standard'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '30',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per active seat',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'seat',
        poolKey: null,
        notes:
          'Per-seat Premium weekly pool (4x Plus) for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5), shared across Grok Build and Grok for that person; seats do not share weekly pools.',
      },
      {
        key: 'team_prepaid_balance',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'organization',
        poolKey: null,
        notes:
          'Shared team prepaid balance for third-party models (API list price + $0.25/M Grok Build Token Rate unless cache-read < $0.10/M) and first-party usage beyond a seat weekly pool.',
      },
    ],
    families: CURSOR_TEAMS_FAMILIES,
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://docs.grok.com/build/agents-window/account/teams/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Self-serve Teams Premium seat ($30/user/month; closest successor to legacy Teams Standard $40/user/month; annual team billing is not listed on Team pricing). Mixable with Super, Ultra, and Free seats. Includes centralized billing, SSO (SAML/OIDC), team marketplace, and admin-enforceable org-wide Privacy Mode (ZDR); default Privacy Mode state before admin enablement is not stated.',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-teams-super',
    name: 'Grok Build Teams Super',
    aliases: ['Grok Build Teams Super seat', 'Legacy Cursor Teams Premium'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '100',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per active seat',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'seat',
        poolKey: null,
        notes:
          'Per-seat Super weekly pool (3.75x Premium / 15x Plus) for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5), shared across Grok Build and Grok for that person; seats do not share weekly pools.',
      },
      {
        key: 'team_prepaid_balance',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'organization',
        poolKey: null,
        notes:
          'Shared team prepaid balance for third-party models (API list price + $0.25/M Grok Build Token Rate unless cache-read < $0.10/M) and first-party usage beyond a seat weekly pool.',
      },
    ],
    families: CURSOR_TEAMS_FAMILIES,
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://docs.grok.com/build/agents-window/account/teams/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Self-serve Teams Super seat ($100/user/month; closest successor to legacy Teams Premium $120/user/month; annual team billing is not listed). Mixable with Premium, Ultra, and Free seats. Includes centralized billing, SSO (SAML/OIDC), team marketplace, and admin-enforceable org-wide Privacy Mode (ZDR); default Privacy Mode state before admin enablement is not stated.',
  },
  {
    providerKey: 'cursor',
    modelDeveloperKey: null,
    key: 'cursor-teams-ultra',
    name: 'Grok Build Teams Ultra',
    aliases: ['Grok Build Teams Ultra seat'],
    kind: 'organization',
    status: 'active',
    prices: [
      {
        amount: '200',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'seat',
        label: 'Monthly per active seat',
      },
    ],
    buckets: [
      {
        key: 'weekly_first_party_pool',
        kind: 'fixed',
        unit: 'usage',
        windowMinutes: 10080,
        scope: 'seat',
        poolKey: null,
        notes:
          'Per-seat Ultra weekly pool (12.5x Premium / 50x Plus) for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, Composer 2.5), shared across Grok Build and Grok for that person; seats do not share weekly pools.',
      },
      {
        key: 'team_prepaid_balance',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'organization',
        poolKey: null,
        notes:
          'Shared team prepaid balance for third-party models (API list price + $0.25/M Grok Build Token Rate unless cache-read < $0.10/M) and first-party usage beyond a seat weekly pool.',
      },
    ],
    families: CURSOR_TEAMS_FAMILIES,
    trainsOnInputsByDefault: null,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl:
      'https://docs.grok.com/build/agents-window/account/teams/pricing',
    checkedAt: '2026-12-07',
    notes:
      'Self-serve Teams Ultra seat ($200/user/month; annual team billing is not listed). Mixable with Premium, Super, and Free seats. Includes centralized billing, SSO (SAML/OIDC), team marketplace, and admin-enforceable org-wide Privacy Mode (ZDR); default Privacy Mode state before admin enablement is not stated.',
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
    checkedAt: '2026-12-07',
    notes:
      'Pay-as-you-go prepaid credits (Standard tier) with no fixed subscription price, no minimums, and no annual plan; 5.5% platform fee on credit purchases, up to 5 workspaces, email support, and DPA via Terms of Service. Pricing page states "700+ models" across "100+ providers" without enumerating individual model families, so families is left empty.',
  },
  {
    providerKey: 'openrouter',
    modelDeveloperKey: null,
    key: 'openrouter-free',
    name: 'OpenRouter Free',
    aliases: ['Free'],
    kind: 'api',
    status: 'active',
    prices: [
      {
        amount: '0',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Free',
      },
    ],
    buckets: [
      {
        key: 'free_models_rpm',
        kind: 'rolling',
        unit: 'requests',
        windowMinutes: 1,
        scope: 'account',
        poolKey: null,
        notes: 'Free models are capped at 20 requests per minute.',
      },
      {
        key: 'free_models_daily',
        kind: 'fixed',
        unit: 'requests',
        windowMinutes: 1440,
        scope: 'account',
        poolKey: null,
        notes:
          '50 requests/day on Free (rising to 1,000 per day once the account has bought at least $10 of credits).',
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
    checkedAt: '2026-12-07',
    notes:
      'Free tier ($0, N/A platform fee) with Chat and API access to "25+ free models" across "4 free providers", up to 5 workspaces, activity logs/export, community support, and DPA via Terms of Service; excludes BYOK, auto-routing, budgets, prompt caching, and management API keys. Individual model families are not enumerated on openrouter.ai/pricing, so families is left empty.',
  },
  {
    providerKey: 'openrouter',
    modelDeveloperKey: null,
    key: 'openrouter-business',
    name: 'OpenRouter Business',
    aliases: ['Business', 'OpenRouter Business Pay-as-you-go'],
    kind: 'organization',
    status: 'active',
    prices: [],
    buckets: [
      {
        key: 'paid_models',
        kind: 'unlimited',
        unit: 'requests',
        windowMinutes: null,
        scope: 'organization',
        poolKey: null,
        notes:
          'OpenRouter sets no plan-based rate limit on paid models; passthrough from providers.',
      },
      {
        key: 'free_models_daily',
        kind: 'fixed',
        unit: 'requests',
        windowMinutes: 1440,
        scope: 'organization',
        poolKey: null,
        notes:
          'Free models are capped at 20 requests per minute and 50 per day, rising to 1,000 per day once the account has bought at least $10 of credits.',
      },
      {
        key: 'byok_allowance',
        kind: 'allowance',
        unit: 'usd',
        windowMinutes: 43200,
        scope: 'organization',
        poolKey: null,
        notes:
          '$25,000 of list-price inference per month through BYOK with no OpenRouter fee; 5% fee after, deducted from credits.',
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
    checkedAt: '2026-12-07',
    notes:
      'Self-serve Business Pay-as-you-go tier (no contract, no minimum spend, no sales call; upgrade in settings) with an 8% platform fee on credit purchases. Adds 1,000 workspaces, EU (eu.openrouter.ai) and US (us.openrouter.ai) in-region routing, Workload Identity Federation, advanced notifications, and signed DPA on request. Pricing page states "700+ models" across "100+ providers" without enumerating families, so families is left empty.',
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
    sourceUrl: 'https://opencode.ai/docs/console/go/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($10/month); no annual plan listed. Covers the subscribing member and the workspace API keys (30 models listed on opencode.ai/console/go, plus Jev 1.14 decision model, text-embedding-3-small, and limited-time free/contributor models Beam Contributor, Iceman Contributor Free, and SubQ Savant 1.4 Free). By default, paid endpoints that train on request data are blocked and many models have 0-day retention (some retain 30–55 days; contributor models require opt-in).',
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
    sourceUrl: 'https://opencode.ai/docs/console/go/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($40/month); no annual plan listed. Covers the subscribing member and the workspace API keys (30 models listed on opencode.ai/console/go, plus Jev 1.14 decision model, text-embedding-3-small, and limited-time free/contributor models). By default, paid endpoints that train on request data are blocked and many models have 0-day retention (some retain 30–55 days; contributor models require opt-in).',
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
    sourceUrl: 'https://opencode.ai/docs/console/go/',
    checkedAt: '2026-12-07',
    notes:
      'Monthly billing only ($20/member/month, 2-member minimum, $40/month); no annual plan listed. Covers every member of the workspace (service accounts are not covered) and starts with Extra Usage on. By default, paid endpoints that train on request data are blocked and many models have 0-day retention (some retain 30–55 days; contributor models require opt-in).',
  },
  {
    providerKey: 'opencode',
    modelDeveloperKey: null,
    key: 'opencode-console-credits',
    name: 'OpenCode Console Credits',
    aliases: ['OpenCode Console', 'OpenCode Pay-as-you-go'],
    kind: 'credits',
    status: 'active',
    prices: [],
    buckets: [
      {
        key: 'prepaid_credits',
        kind: 'credits',
        unit: 'usd',
        windowMinutes: null,
        scope: 'organization',
        poolKey: null,
        notes:
          'Workspace prepaid credit balance ($10, $50, $100, or custom amount; optional auto-recharge). Paid requests fail with HTTP 402 once the balance reaches zero; balance never goes negative.',
      },
    ],
    families: [],
    trainsOnInputsByDefault: false,
    optOutAvailable: true,
    zeroRetentionAvailable: true,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://opencode.ai/docs/console/billing/',
    checkedAt: '2026-12-07',
    notes:
      'OpenCode Console is free for any team size with no seat fees; pay only for hosted inference from prepaid workspace credits (4.6% + $0.31 processing fee added on credit purchases; invoiced billing available via support). Also backs Extra Usage beyond Go limits. Supports proprietary and open-source hosted models without fixed plan caps, so families is left empty; workspace privacy defaults block paid training endpoints.',
  },
]
