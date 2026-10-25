import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared.js'

function kimi(
  key: string,
  name: string,
  effort: string[] | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family: 'kimi',
    providerKey: 'moonshot',
    developerOrganizationKey: 'moonshot',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'verified',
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
    sourceKey: 'moonshot',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const MOONSHOT_MODELS: SeedModel[] = [
  // Kimi K3 currently exposes only max through the compatibility interface.
  // Future levels arrive via discovery, not seed promises.
  kimi('kimi-k3', 'Kimi K3', ['max'], 'active', {
    verificationStatus: 'unverified',
  }),
  kimi('kimi-k2.7-code', 'Kimi K2.7 Code', null, 'active', {
    verificationStatus: 'ecosystem-observed',
  }),
  kimi('kimi-k2.6', 'Kimi K2.6', null, 'active', {
    verificationStatus: 'ecosystem-observed',
  }),
  kimi('kimi-k2.5', 'Kimi K2.5', null, 'legacy', {
    verificationStatus: 'ecosystem-observed',
  }),
]
