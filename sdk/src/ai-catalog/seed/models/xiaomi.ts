import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
} from './_shared.js'

// Xiaomi MiMo: active API names with release lineage reconciled by the Xiaomi
// source adapter. Graded effort is undiscovered — never guessed.
function mimo(
  key: string,
  name: string,
  contextWindow: number | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family: 'mimo',
    providerKey: 'xiaomi',
    developerOrganizationKey: 'xiaomi',
    lifecycle,
    recordClass: 'canonical',
    verificationStatus: 'ecosystem-observed',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    contextWindow: contextWindow ?? undefined,
    runtimeOptions: [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'xiaomi',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const XIAOMI_MODELS: SeedModel[] = [
  mimo('mimo-v2.6-pro', 'MiMo V2.6 Pro', 1_000_000, 'active'),
  mimo('mimo-v2.6-flash', 'MiMo V2.6 Flash', null, 'active'),
  mimo('mimo-v2-pro', 'MiMo V2 Pro', null, 'legacy', {
    verificationStatus: 'verified',
  }),
  mimo('mimo-v2-flash', 'MiMo V2 Flash', null, 'legacy', {
    verificationStatus: 'verified',
  }),
]
