import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared.js'

// Mistral documents adjustable reasoning_effort with none/high verified for
// current Large/Medium/Small. No additional levels are invented here.
function mistral(
  key: string,
  name: string,
  family: string,
  effort: string[] | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family,
    providerKey: 'mistral',
    developerOrganizationKey: 'mistral',
    lifecycle,
    recordClass:
      lifecycle === 'active'
        ? 'canonical'
        : lifecycle === 'preview'
          ? 'canonical'
          : 'legacy',
    verificationStatus: 'verified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...(effort ? REASONING_CAPABILITIES : {}),
    },
    runtimeOptions: effort ? [effortOption('reasoning_effort', effort)] : [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'mistral',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const MISTRAL_MODELS: SeedModel[] = [
  mistral(
    'mistral-large-4',
    'Mistral Large 4',
    'mistral-large',
    ['none', 'high'],
    'active'
  ),
  mistral(
    'mistral-medium-3-5',
    'Mistral Medium 3.5',
    'mistral-medium',
    ['none', 'high'],
    'active'
  ),
  mistral(
    'mistral-small-4',
    'Mistral Small 4',
    'mistral-small',
    ['none', 'high'],
    'active'
  ),
  mistral('codestral', 'Codestral', 'codestral', null, 'active'),
  mistral('leanstral', 'Leanstral', 'leanstral', null, 'preview', {
    verificationStatus: 'ecosystem-observed',
  }),
  mistral('devstral-2', 'Devstral 2', 'devstral', null, 'deprecated'),
  mistral(
    'devstral-small-2',
    'Devstral Small 2',
    'devstral',
    null,
    'deprecated'
  ),
]
