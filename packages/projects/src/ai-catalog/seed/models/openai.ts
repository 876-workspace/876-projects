import type { SeedModelInput as SeedModel } from '../types'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
  modeOption,
} from './_shared'

const FULL_EFFORT = ['low', 'medium', 'high', 'xhigh', 'max']
const LUNA_EFFORT = ['none', 'low', 'medium', 'high', 'xhigh', 'max']
const STANDARD_PRO = ['standard', 'pro']

function gpt(
  key: string,
  name: string,
  family: string,
  effort: string[],
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family,
    providerKey: 'openai',
    developerOrganizationKey: 'openai',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'authoritative',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    runtimeOptions: [
      effortOption('reasoning_effort', effort),
      modeOption('reasoning_mode', STANDARD_PRO, 'standard'),
    ],
    aliases: [],
    externalRefs: [],
    sourceKey: 'openai',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const OPENAI_MODELS: SeedModel[] = [
  gpt('gpt-6-astra', 'GPT-6 Astra', 'gpt-6', FULL_EFFORT, 'active', {
    documentationUrl: 'https://platform.openai.com/docs/models',
  }),
  gpt('gpt-6.1-sol', 'GPT-6.1 Sol', 'gpt-6', FULL_EFFORT, 'active'),
  gpt('gpt-6-sol', 'GPT-6 Sol', 'gpt-6', LUNA_EFFORT, 'legacy', {
    aliases: [{ alias: 'openai/gpt-6-sol' }, { alias: 'openai:gpt-6-sol' }],
  }),
  gpt('gpt-6-luna', 'GPT-6 Luna', 'gpt-6', LUNA_EFFORT, 'active'),
  {
    ...gpt('gpt-5.6-sol', 'GPT-5.6 Sol', 'gpt-5', FULL_EFFORT, 'active'),
    runtimeOptions: [effortOption('reasoning_effort', FULL_EFFORT)],
  },
  {
    ...gpt('gpt-5.6-terra', 'GPT-5.6 Terra', 'gpt-5', FULL_EFFORT, 'active'),
    runtimeOptions: [effortOption('reasoning_effort', FULL_EFFORT)],
  },
  {
    ...gpt('gpt-5.6-luna', 'GPT-5.6 Luna', 'gpt-5', LUNA_EFFORT, 'active'),
    runtimeOptions: [effortOption('reasoning_effort', LUNA_EFFORT)],
  },
  gpt('gpt-5.5', 'GPT-5.5', 'gpt-5', FULL_EFFORT, 'legacy'),
  gpt('gpt-5.4', 'GPT-5.4', 'gpt-5', FULL_EFFORT, 'legacy'),
  gpt('gpt-5.4-mini', 'GPT-5.4 Mini', 'gpt-5', FULL_EFFORT, 'legacy'),
  gpt('gpt-5.4-nano', 'GPT-5.4 Nano', 'gpt-5', FULL_EFFORT, 'legacy'),
  gpt('gpt-5.3-codex', 'GPT-5.3 Codex', 'gpt-5', FULL_EFFORT, 'deprecated'),
  gpt('gpt-5.2', 'GPT-5.2', 'gpt-5', FULL_EFFORT, 'legacy'),
  {
    key: 'gpt-4.1',
    name: 'GPT-4.1',
    family: 'gpt-4',
    providerKey: 'openai',
    developerOrganizationKey: 'openai',
    lifecycle: 'legacy',
    recordClass: 'legacy',
    verificationStatus: 'verified',
    capabilities: { ...TOOL_CAPABILITIES, ...VISION_CAPABILITIES },
    runtimeOptions: [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'openai',
    lastVerifiedAt: '2026-10-11',
  },
  {
    key: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    family: 'gpt-4',
    providerKey: 'openai',
    developerOrganizationKey: 'openai',
    lifecycle: 'legacy',
    recordClass: 'legacy',
    verificationStatus: 'verified',
    capabilities: { ...TOOL_CAPABILITIES, ...VISION_CAPABILITIES },
    runtimeOptions: [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'openai',
    lastVerifiedAt: '2026-10-11',
  },
]
