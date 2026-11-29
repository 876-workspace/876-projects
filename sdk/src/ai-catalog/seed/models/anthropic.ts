import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared.js'

const FULL_EFFORT = ['low', 'medium', 'high', 'xhigh', 'max']

function claude(
  key: string,
  name: string,
  family: string,
  effort: string[],
  defaultEffort: string | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family,
    providerKey: 'anthropic',
    developerOrganizationKey: 'anthropic',
    lifecycle,
    recordClass:
      lifecycle === 'active'
        ? 'canonical'
        : lifecycle === 'restricted'
          ? 'restricted'
          : 'legacy',
    verificationStatus: 'unverified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    runtimeOptions: [effortOption('effort', effort, defaultEffort, 'Effort')],
    aliases: [],
    externalRefs: [],
    sourceKey: 'anthropic',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const ANTHROPIC_MODELS: SeedModel[] = [
  claude(
    'claude-fable-5-2',
    'Claude Fable 5.2',
    'claude-fable',
    FULL_EFFORT,
    'high',
    'active'
  ),
  claude(
    'claude-fable-5-1',
    'Claude Fable 5.1',
    'claude-fable',
    FULL_EFFORT,
    'high',
    'active'
  ),
  claude(
    'claude-opus-5-5',
    'Claude Opus 5.5',
    'claude-opus',
    FULL_EFFORT,
    'medium',
    'active'
  ),
  claude(
    'claude-sonnet-5-5',
    'Claude Sonnet 5.5',
    'claude-sonnet',
    FULL_EFFORT,
    'high',
    'active',
    {
      aliases: [{ alias: 'anthropic/claude-sonnet-5-5' }],
    }
  ),
  claude(
    'claude-haiku-5-5',
    'Claude Haiku 5.5',
    'claude-haiku',
    FULL_EFFORT,
    'medium',
    'active'
  ),
  claude(
    'claude-mythos-5-1',
    'Claude Mythos 5.1',
    'claude-mythos',
    FULL_EFFORT,
    null,
    'restricted',
    {
      verificationStatus: 'ecosystem-observed',
      sourceKey: 'runtime-observation',
    }
  ),
  claude(
    'claude-fable-5',
    'Claude Fable 5',
    'claude-fable',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  claude(
    'claude-mythos-5',
    'Claude Mythos 5',
    'claude-mythos',
    FULL_EFFORT,
    null,
    'restricted',
    {
      verificationStatus: 'ecosystem-observed',
      sourceKey: 'runtime-observation',
    }
  ),
  claude(
    'claude-opus-5',
    'Claude Opus 5',
    'claude-opus',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  claude(
    'claude-sonnet-5',
    'Claude Sonnet 5',
    'claude-sonnet',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  claude(
    'claude-opus-4-8',
    'Claude Opus 4.8',
    'claude-opus',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  claude(
    'claude-opus-4-7',
    'Claude Opus 4.7',
    'claude-opus',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  claude(
    'claude-opus-4-6',
    'Claude Opus 4.6',
    'claude-opus',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  claude(
    'claude-sonnet-4-6',
    'Claude Sonnet 4.6',
    'claude-sonnet',
    FULL_EFFORT,
    null,
    'legacy'
  ),
  {
    ...claude(
      'claude-haiku-4-5',
      'Claude Haiku 4.5',
      'claude-haiku',
      ['low', 'medium', 'high'],
      null,
      'legacy'
    ),
    verificationStatus: 'verified',
  },
]
