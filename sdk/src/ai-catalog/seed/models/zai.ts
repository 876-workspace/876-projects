import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared.js'

function glm(
  key: string,
  name: string,
  effort: string[] | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family: 'glm',
    providerKey: 'zhipu',
    developerOrganizationKey: 'zai',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'unverified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...(effort ? REASONING_CAPABILITIES : {}),
    },
    runtimeOptions: effort
      ? [effortOption('reasoning_effort', effort, 'max')]
      : [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'zai',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const ZAI_MODELS: SeedModel[] = [
  // GLM-5.3 never permits thinking to be disabled: no `none`.
  {
    ...glm('glm-5.3', 'GLM 5.3', ['low', 'high', 'max'], 'active'),
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    runtimeOptions: [
      effortOption('reasoning_effort', ['low', 'high', 'max'], 'max'),
      {
        semanticKey: 'reasoning.enabled',
        rawKey: 'thinking_enabled',
        label: 'Thinking enabled',
        type: 'boolean',
        defaultValue: null,
      },
    ],
  },
  glm('glm-5.3-flash', 'GLM 5.3 Flash', ['low', 'high', 'max'], 'active', {
    verificationStatus: 'verified',
  }),
  glm('glm-5.2', 'GLM 5.2', null, 'legacy', { verificationStatus: 'verified' }),
  glm('glm-5', 'GLM 5', null, 'legacy', { verificationStatus: 'verified' }),
  glm('glm-4.7', 'GLM 4.7', null, 'legacy', { verificationStatus: 'verified' }),
]
