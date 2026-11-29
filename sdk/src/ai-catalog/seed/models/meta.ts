import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
} from './_shared.js'

function muse(
  key: string,
  name: string,
  family: string,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family,
    providerKey: 'meta',
    developerOrganizationKey: 'meta',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'unverified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...REASONING_CAPABILITIES,
    },
    // Adjustable effort undiscovered for Muse Spark: never invent a scale.
    runtimeOptions: [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'meta',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

function llama(
  key: string,
  name: string,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    ...muse(key, name, 'llama-4', lifecycle, extra),
    providerKey: 'meta',
  }
}

export const META_MODELS: SeedModel[] = [
  muse('muse-spark-1.3', 'Muse Spark 1.3', 'muse-spark', 'active', {
    aliases: [{ alias: 'muse-spark-1.3-contributor' }],
  }),
  muse('muse-spark-1.2', 'Muse Spark 1.2', 'muse-spark', 'legacy', {
    verificationStatus: 'verified',
  }),
  muse('muse-spark-1.1', 'Muse Spark 1.1', 'muse-spark', 'legacy', {
    verificationStatus: 'verified',
  }),
  llama('llama-4-maverick', 'Llama 4 Maverick', 'active', {
    verificationStatus: 'verified',
  }),
  llama('llama-4-scout', 'Llama 4 Scout', 'active', {
    verificationStatus: 'verified',
  }),
]
