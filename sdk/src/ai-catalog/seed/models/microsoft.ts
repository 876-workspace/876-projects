import type { SeedModelInput as SeedModel } from '../types.js'
import { TOOL_CAPABILITIES, VISION_CAPABILITIES } from './_shared.js'

// Microsoft as a model developer (observed via the Copilot catalogue),
// not merely a platform company. Capabilities are discovered, never
// inferred from Copilot's UI.
export const MICROSOFT_MODELS: SeedModel[] = [
  {
    key: 'mai-code-1-1-flash',
    name: 'MAI-Code-1.1-Flash',
    family: 'mai-code',
    providerKey: 'microsoft',
    developerOrganizationKey: 'microsoft',
    lifecycle: 'active',
    recordClass: 'canonical',
    verificationStatus: 'ecosystem-observed',
    capabilities: { ...TOOL_CAPABILITIES, ...VISION_CAPABILITIES },
    runtimeOptions: [],
    aliases: [{ alias: 'MAI-Code-1.1-Flash' }],
    externalRefs: [
      { sourceKey: 'github-copilot', externalId: 'MAI-Code-1.1-Flash' },
    ],
    sourceKey: 'github-copilot',
    lastVerifiedAt: '2026-10-11',
  },
]
