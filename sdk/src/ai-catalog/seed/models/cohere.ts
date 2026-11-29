import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
} from './_shared.js'

// Cohere exposes reasoning/thinking budget controls through its own API —
// represented here as generic descriptors, never an OpenAI-style effort
// scale until a source adapter reports one.
function cohere(
  key: string,
  name: string,
  lifecycle: SeedModel['lifecycle'],
  thinkingBudget: boolean,
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family: 'command',
    providerKey: 'cohere',
    developerOrganizationKey: 'cohere',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'verified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...(thinkingBudget ? REASONING_CAPABILITIES : {}),
    },
    runtimeOptions: thinkingBudget
      ? [
          {
            semanticKey: 'reasoning.token-budget',
            rawKey: 'thinking_budget_tokens',
            label: 'Thinking budget (tokens)',
            type: 'integer',
          },
        ]
      : [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'cohere',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const COHERE_MODELS: SeedModel[] = [
  cohere('command-a-plus-05-2026', 'Command A+ (05-2026)', 'active', true, {
    verificationStatus: 'unverified',
  }),
  cohere(
    'command-a-reasoning-08-2025',
    'Command A Reasoning (08-2025)',
    'active',
    true
  ),
  cohere('command-a-03-2025', 'Command A (03-2025)', 'legacy', false),
  {
    ...cohere('north-mini-code-1-0', 'North Mini Code 1.0', 'active', true, {
      family: 'north',
      verificationStatus: 'ecosystem-observed',
    }),
  },
]
