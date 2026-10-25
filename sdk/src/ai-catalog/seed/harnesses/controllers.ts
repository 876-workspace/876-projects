import type { SeedHarnessInput as SeedHarness } from '../types.js'

const V = '2026-10-11'

// Control surfaces, hosts, and ecosystem-observed agents. A controller (T3
// Code) never executes a model itself: executions record both
// controllerHarnessKey and the harness that actually ran the work.
export const CONTROLLER_HARNESSES: SeedHarness[] = [
  {
    key: 't3-code',
    name: 'T3 Code',
    organizationKey: 't3-code',
    kind: 'controller',
    status: 'active',
    capabilities: {
      'remote-control': true,
      'live-presence': true,
      transcripts: true,
    },
    verificationStatus: 'verified',
    sourceKey: 't3-code',
    lastVerifiedAt: V,
  },
  {
    key: 'pi',
    name: 'Pi',
    organizationKey: null,
    kind: 'terminal-agent',
    status: 'observed',
    capabilities: {},
    verificationStatus: 'unverified',
    sourceKey: 'runtime-observation',
    lastVerifiedAt: V,
  },
  {
    key: 'openclaw',
    name: 'OpenClaw',
    organizationKey: null,
    kind: 'coding-agent',
    status: 'observed',
    capabilities: {},
    iconKey: 'harnesses/openclaw',
    verificationStatus: 'unverified',
    sourceKey: 'runtime-observation',
    lastVerifiedAt: V,
  },
  {
    key: 'deepseek-harness',
    name: 'DeepSeek Harness',
    organizationKey: 'deepseek',
    kind: 'general-ai-surface',
    status: 'observed',
    capabilities: { 'model-selection': true },
    verificationStatus: 'unverified',
    sourceKey: 'runtime-observation',
    lastVerifiedAt: V,
  },
]
