import type { ExecutionReview, ReviewFinding } from '@876/projects/reviews'

export function review(
  overrides: Partial<ExecutionReview> = {}
): ExecutionReview {
  return {
    id: 'exrev_1',
    tenantId: 't',
    executionId: 'exec_1',
    sourceReportId: null,
    reviewerUserId: 'user_1',
    reviewerExecutionId: null,
    verdict: 'changes_requested',
    summaryMarkdown: 'Two problems.',
    reviewedRevision: null,
    reviewedCriteria: [],
    verificationIds: [],
    briefContentHash: null,
    provenance: 'manual',
    sourceRef: null,
    createdAt: 1_700_000_000,
    ...overrides,
  }
}

export function finding(overrides: Partial<ReviewFinding> = {}): ReviewFinding {
  return {
    id: 'rfind_1',
    tenantId: 't',
    reviewId: 'exrev_1',
    executionId: 'exec_1',
    briefId: 'brief_1',
    position: 0,
    label: 'F01',
    title: 'Missing test',
    descriptionMarkdown: '',
    category: 'missing-test',
    severity: 'major',
    status: 'open',
    cause: 'implementation',
    attribution: 'unknown',
    evidence: [{ kind: 'file', path: 'src/a.ts', startLine: 3, endLine: 9 }],
    criterionId: null,
    provenance: 'manual',
    escaped: false,
    linkedIssueId: null,
    dismissReason: null,
    createdAt: 1_700_000_000,
    updatedAt: 1_700_000_000,
    remediations: [],
    ...overrides,
  }
}
