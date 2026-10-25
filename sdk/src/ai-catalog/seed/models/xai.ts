import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared.js'

function grok(
  key: string,
  name: string,
  effort: string[] | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family: 'grok',
    providerKey: 'xai',
    developerOrganizationKey: 'xai',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'unverified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...(effort ? REASONING_CAPABILITIES : {}),
    },
    // Reasoning cannot be disabled on Grok: no `none` in any set.
    runtimeOptions: effort
      ? [effortOption('reasoning_effort', effort, 'high')]
      : [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'xai',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const XAI_MODELS: SeedModel[] = [
  grok('grok-4.7', 'Grok 4.7', ['low', 'medium', 'high', 'xhigh'], 'active'),
  grok('grok-4.6', 'Grok 4.6', ['low', 'medium', 'high', 'xhigh'], 'active', {
    verificationStatus: 'verified',
  }),
  grok('grok-4.5', 'Grok 4.5', ['low', 'medium', 'high'], 'legacy', {
    verificationStatus: 'verified',
  }),
  // Effort here is agent-count semantics, not reasoning depth: it must never
  // normalize blindly into reasoning.effort canonical values.
  {
    ...grok('grok-4.20-multi-agent', 'Grok 4.20 Multi-Agent', null, 'active'),
    capabilities: { ...TOOL_CAPABILITIES, reasoning: true },
    runtimeOptions: [
      {
        semanticKey: 'custom',
        rawKey: 'reasoning_effort',
        label: 'Agent count',
        type: 'select',
        options: ['low', 'medium', 'high', 'xhigh'],
        defaultValue: 'medium',
      },
    ],
    verificationStatus: 'verified',
  },
  {
    ...grok('grok-code-fast-1', 'Grok Code Fast 1', null, 'active'),
    verificationStatus: 'ecosystem-observed',
    sourceKey: 'runtime-observation',
  },
]
