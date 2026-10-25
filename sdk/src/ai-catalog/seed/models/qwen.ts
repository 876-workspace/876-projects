import type { SeedModelInput as SeedModel } from '../types.js'
import {
  REASONING_CAPABILITIES,
  TOOL_CAPABILITIES,
  VISION_CAPABILITIES,
  effortOption,
} from './_shared.js'

// Qwen hybrid-thinking families. Native text-model vocabulary is
// none/low/medium/xhigh with default xhigh; compatibility mappings
// (minimal->low, high->xhigh, max->xhigh) belong to the source adapter,
// not to the canonical record.
const QWEN_38_EFFORT = ['none', 'low', 'medium', 'xhigh']

function qwen(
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
    providerKey: 'alibaba',
    developerOrganizationKey: 'alibaba',
    lifecycle,
    recordClass: lifecycle === 'active' ? 'canonical' : 'legacy',
    verificationStatus: 'verified',
    capabilities: {
      ...TOOL_CAPABILITIES,
      ...VISION_CAPABILITIES,
      ...(effort ? REASONING_CAPABILITIES : {}),
    },
    runtimeOptions: effort
      ? [effortOption('reasoning_effort', effort, 'xhigh')]
      : [],
    aliases: [],
    externalRefs: [],
    sourceKey: 'alibaba',
    lastVerifiedAt: '2026-10-11',
    ...extra,
  }
}

export const QWEN_MODELS: SeedModel[] = [
  qwen('qwen3.8-max', 'Qwen 3.8 Max', 'qwen-3-8', QWEN_38_EFFORT, 'active'),
  qwen(
    'qwen3.8-max-0902',
    'Qwen 3.8 Max 0902',
    'qwen-3-8',
    QWEN_38_EFFORT,
    'active',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen('qwen3.8-flash', 'Qwen 3.8 Flash', 'qwen-3-8', QWEN_38_EFFORT, 'active'),
  qwen(
    'qwen3.8-2.4t-a95b',
    'Qwen 3.8 2.4T-A95B',
    'qwen-3-8',
    QWEN_38_EFFORT,
    'active',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen('qwen3.8-27b', 'Qwen 3.8 27B', 'qwen-3-8', QWEN_38_EFFORT, 'active', {
    verificationStatus: 'ecosystem-observed',
  }),
  qwen(
    'qwen3.8-omni-flash',
    'Qwen 3.8 Omni Flash',
    'qwen-3-8',
    QWEN_38_EFFORT,
    'active',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen('qwen3.7-max', 'Qwen 3.7 Max', 'qwen-3-7', QWEN_38_EFFORT, 'active'),
  qwen('qwen3.7-plus', 'Qwen 3.7 Plus', 'qwen-3-7', QWEN_38_EFFORT, 'active'),
  qwen('qwen3.7-flash', 'Qwen 3.7 Flash', 'qwen-3-7', QWEN_38_EFFORT, 'active'),
  qwen('qwen3.6-plus', 'Qwen 3.6 Plus', 'qwen-3-6', QWEN_38_EFFORT, 'active', {
    verificationStatus: 'ecosystem-observed',
  }),
  qwen(
    'qwen3.6-flash',
    'Qwen 3.6 Flash',
    'qwen-3-6',
    QWEN_38_EFFORT,
    'active',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen(
    'qwen3.6-35b-a3b',
    'Qwen 3.6 35B-A3B',
    'qwen-3-6',
    QWEN_38_EFFORT,
    'active',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen(
    'qwen3-coder-plus',
    'Qwen 3 Coder Plus',
    'qwen-3-coder',
    QWEN_38_EFFORT,
    'active',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen(
    'qwen3-coder-next',
    'Qwen 3 Coder Next',
    'qwen-3-coder',
    QWEN_38_EFFORT,
    'preview',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
  qwen(
    'qwen3-max-2026-01-23',
    'Qwen 3 Max 2026-01-23',
    'qwen-3',
    QWEN_38_EFFORT,
    'legacy',
    {
      verificationStatus: 'ecosystem-observed',
    }
  ),
]
