import type { BriefKind } from '@876/projects/contracts'

export const briefCapabilities: Partial<Record<BriefKind, string>> = {
  research: 'researcher',
  implementation: 'implementer',
  review: 'reviewer',
  verification: 'verifier',
}
