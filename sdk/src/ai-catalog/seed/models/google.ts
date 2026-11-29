import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  thinkingLevelOption,
} from './_shared.js'

function gemini(
  key: string,
  name: string,
  family: string,
  thinking: string[] | null,
  lifecycle: SeedModel['lifecycle'],
  extra?: Partial<SeedModel>
): SeedModel {
  return {
    key,
    name,
    family,
    providerKey: 'google',
    developerOrganizationKey: 'google',
    lifecycle,
    recordClass:
      lifecycle === 'active' || lifecycle === 'preview'
        ? 'canonical'
        : 'legacy',
    verificationStatus: 'unverified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...(thinking ? REASONING_CAPABILITIES : {}),
    },
    runtimeOptions: thinking ? [thinkingLevelOption(thinking)] : [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'google',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const GOOGLE_MODELS: SeedModel[] = [
  gemini(
    'gemini-3.8-flash',
    'Gemini 3.8 Flash',
    'gemini-3',
    ['low', 'medium', 'high'],
    'active'
  ),
  gemini(
    'gemini-3.7-flash',
    'Gemini 3.7 Flash',
    'gemini-3',
    ['low', 'medium', 'high'],
    'active',
    {
      verificationStatus: 'verified',
    }
  ),
  gemini(
    'gemini-3.6-flash',
    'Gemini 3.6 Flash',
    'gemini-3',
    ['minimal', 'low', 'medium', 'high'],
    'active'
  ),
  gemini(
    'gemini-3.5-flash',
    'Gemini 3.5 Flash',
    'gemini-3',
    ['low', 'medium', 'high'],
    'legacy',
    {
      verificationStatus: 'verified',
    }
  ),
  gemini(
    'gemini-3.5-flash-lite',
    'Gemini 3.5 Flash-Lite',
    'gemini-3',
    ['minimal', 'low', 'medium', 'high'],
    'active'
  ),
  gemini(
    'gemini-3.1-pro',
    'Gemini 3.1 Pro Preview',
    'gemini-3',
    ['low', 'medium', 'high'],
    'preview'
  ),
  gemini(
    'gemini-3.1-flash-lite',
    'Gemini 3.1 Flash-Lite',
    'gemini-3',
    ['minimal', 'low', 'medium', 'high'],
    'active',
    {
      verificationStatus: 'verified',
    }
  ),
  gemini(
    'gemini-3.1-flash-lite-image',
    'Gemini 3.1 Flash-Lite Image',
    'gemini-3',
    ['minimal', 'high'],
    'active',
    {
      verificationStatus: 'verified',
    }
  ),
  gemini(
    'gemini-3-flash-preview',
    'Gemini 3 Flash Preview',
    'gemini-3',
    ['minimal', 'low', 'medium', 'high'],
    'preview'
  ),
  gemini(
    'gemini-3-pro-preview',
    'Gemini 3 Pro Preview',
    'gemini-3',
    ['low', 'high'],
    'preview'
  ),
  gemini(
    'gemini-2.5-pro',
    'Gemini 2.5 Pro',
    'gemini-2',
    ['low', 'medium', 'high'],
    'legacy',
    {
      verificationStatus: 'verified',
    }
  ),
  gemini(
    'gemini-2.5-flash',
    'Gemini 2.5 Flash',
    'gemini-2',
    ['low', 'medium', 'high'],
    'legacy',
    {
      verificationStatus: 'verified',
    }
  ),
  gemini(
    'gemini-2.5-flash-lite',
    'Gemini 2.5 Flash-Lite',
    'gemini-2',
    ['low', 'medium', 'high'],
    'legacy',
    {
      verificationStatus: 'verified',
    }
  ),
]
