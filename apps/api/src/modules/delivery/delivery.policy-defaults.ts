import { DEFAULT_TAP_LEVEL } from '@876/projects/runtime/tap'

export const DEVELOPMENT_POLICY_DEFAULTS = {
  // Tracking v2: policy defines healthy-tracking expectations, never
  // permission to terminate implementation.
  policyVersion: 2,
  trackingMode: 'standard',
  planPolicy: 'on-demand',
  nativeTaskSync: false,
  briefPolicy: 'delegated-only',
  reportPolicy: 'all-executions',
  verificationPolicy: 'recommended',
  verificationReuse: 'allowed',
  docsImpactPolicy: 'required',
  // Shadow-first rollout: enforcement stays advisory until quality is
  // measured on real history. Synthetic shadow coverage is regression
  // protection, not rollout evidence. required-for-health remains an
  // explicit opt-in. The Tier 1 gate is on by default: an open contract
  // requirement blocks successful completion only.
  docsEnforcementPolicy: 'advisory',
  docsTier1Gate: true,
  docsRigor: 'lightweight',
  docsSignoffPolicy: 'off',
  decisionApproval: 'agent',
  reconciliationPolicy: 'required',
  developmentLinkPolicy: 'when-known',
  childResultVisibility: 'summary',
  repositoryBootstrapPolicy: 'link-if-known',
  transcriptCapture: 'off',
  traceCapture: 'off',
  liveCapture: DEFAULT_TAP_LEVEL,
  captureMainAgent: true,
  captureSubagents: true,
  transcriptRetentionDays: 30,
  traceRetentionDays: 30,
  captureToolPayloads: false,
  workItemRoles: {},
  executionRules: [],
} as const
