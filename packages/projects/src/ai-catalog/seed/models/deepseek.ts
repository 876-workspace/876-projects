import type { SeedModelInput as SeedModel } from '../types'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared'

export const DEEPSEEK_MODELS: SeedModel[] = [
  {
    key: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    family: 'deepseek-v4',
    providerKey: 'deepseek',
    developerOrganizationKey: 'deepseek',
    lifecycle: 'active',
    recordClass: 'canonical',
    verificationStatus: 'authoritative',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    // Native vocabulary is low/high/max. Do not pretend medium == high.
    runtimeOptions: [
      effortOption('reasoning_effort', ['low', 'high', 'max'], 'high'),
    ],
    aliases: [{ alias: 'deepseek-flash' }],
    externalRefs: [],
    sourceKey: 'deepseek',
    lastVerifiedAt: '2026-10-11',
  },
  {
    key: 'deepseek-v4-pro',
    name: 'DeepSeek V4 Pro',
    family: 'deepseek-v4',
    providerKey: 'deepseek',
    developerOrganizationKey: 'deepseek',
    lifecycle: 'active',
    recordClass: 'canonical',
    verificationStatus: 'authoritative',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    runtimeOptions: [
      effortOption('reasoning_effort', ['low', 'high', 'max'], 'high'),
    ],
    aliases: [{ alias: 'deepseek-v4' }],
    externalRefs: [],
    sourceKey: 'deepseek',
    lastVerifiedAt: '2026-10-11',
  },
  {
    key: 'deepseek-v4-flash',
    name: 'DeepSeek V4 Flash',
    family: 'deepseek-v4',
    providerKey: 'deepseek',
    developerOrganizationKey: 'deepseek',
    lifecycle: 'legacy',
    recordClass: 'legacy',
    verificationStatus: 'verified',
    capabilities: { ...TOOL_CAPABILITIES, ...REASONING_CAPABILITIES },
    runtimeOptions: [
      effortOption('reasoning_effort', ['low', 'high', 'max'], 'high'),
    ],
    aliases: [],
    externalRefs: [],
    sourceKey: 'deepseek',
    lastVerifiedAt: '2026-10-11',
  },
]
