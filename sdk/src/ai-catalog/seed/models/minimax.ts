import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
} from './_shared.js'

// MiniMax uses a thinking mode (enabled/adaptive/disabled), not a graded
// effort scale. Represented as reasoning.mode so nothing manufactures
// low/medium/high levels the provider never defined.
function minimax(
  key: string,
  name: string,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family: 'minimax-m',
    providerKey: 'minimax',
    developerOrganizationKey: 'minimax',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'verified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    runtimeOptions: [
      {
        semanticKey: 'reasoning.mode',
        rawKey: 'thinking',
        label: 'Thinking',
        type: 'select',
        options: ['enabled', 'adaptive', 'disabled'],
        defaultValue: 'enabled',
      },
    ],
    aliases: [],
    externalRefs: [],
    sourceKey: 'minimax',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const MINIMAX_MODELS: SeedModel[] = [
  minimax('minimax-m3', 'MiniMax M3', 'active'),
  minimax('minimax-m2-7', 'MiniMax M2.7', 'active', {
    verificationStatus: 'ecosystem-observed',
  }),
  minimax('minimax-m2-5', 'MiniMax M2.5', 'legacy', {
    verificationStatus: 'ecosystem-observed',
  }),
  minimax('minimax-m2-1', 'MiniMax M2.1', 'legacy', {
    verificationStatus: 'ecosystem-observed',
  }),
]
