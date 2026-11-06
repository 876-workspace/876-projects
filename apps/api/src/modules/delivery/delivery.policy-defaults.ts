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
  docsImpactPolicy: 'required',
  // Shadow-first rollout: enforcement stays advisory until quality is
  // measured on real history. Synthetic shadow coverage is regression
  // protection, not rollout evidence. required-for-health and the Tier 1
  // gate remain explicit opt-ins.
  docsEnforcementPolicy: 'advisory',
  docsTier1Gate: false,
  docsRigor: 'lightweight',
  docsSignoffPolicy: 'off',
  decisionApproval: 'agent',
  reconciliationPolicy: 'required',
  developmentLinkPolicy: 'when-known',
  childResultVisibility: 'summary',
  repositoryBootstrapPolicy: 'link-if-known',
  transcriptCapture: 'off',
  traceCapture: 'off',
  captureMainAgent: true,
  captureSubagents: true,
  transcriptRetentionDays: 30,
  traceRetentionDays: 30,
  captureToolPayloads: false,
  workItemRoles: {},
} as const
