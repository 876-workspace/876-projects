import { describe, expect, it } from 'vitest'
import { DEFAULT_TAP_LEVEL } from './runtime/tap.js'

import {
  commentSchema,
  deletedSchema,
  developmentTrackingPolicySchema,
  issueEventSchema,
  issueListSchema,
  issueSchema,
  labelSchema,
  listEnvelopeSchema,
  projectMemberSchema,
  projectSchema,
  tenantSchema,
  decisionRevisionSchema,
  decisionHistorySchema,
  decisionImpactSchema,
  decisionCheckSchema,
  briefSchema,
  verificationReuseSchema,
  verificationSchema,
  verificationToolchainSchema,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  PROJECT_HEALTHS,
  PROJECT_MEMBER_ROLES,
  PROJECT_STATUSES,
  type Issue,
} from './types.js'
import { CHECK_STATUSES, checkStatusSchema } from './delivery-enums.js'

const sampleType = {
  object: 'projects.work-item-type' as const,
  id: 'wit_task_1',
  tenantId: 'ten_abc',
  key: 'task',
  name: 'Task',
  iconKey: 'circle-check',
  color: '#3b82f6',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
  createdAt: 1680000000,
  updatedAt: 1680000000,
}

const sampleState = {
  object: 'projects.workflow-state' as const,
  id: 'wfs_in_progress_1',
  tenantId: 'ten_abc',
  key: 'in-progress',
  name: 'In progress',
  category: 'started' as const,
  color: '#64748b',
  description: null,
  isDefault: false,
  position: 1,
  archivedAt: null,
  createdAt: 1680000000,
  updatedAt: 1680000000,
}

const validIssue: Issue = {
  object: 'projects.issue',
  id: 'iss_123',
  tenantId: 'ten_abc',
  projectId: 'prj_xyz',
  projectKey: 'PROJ',
  number: 42,
  identifier: 'PROJ-42',
  title: 'Fix the bug',
  description: 'Detailed description',
  status: 'in-progress',
  typeKey: 'task',
  type: sampleType,
  state: sampleState,
  goal: null,
  taskListId: null,
  cycleId: null,
  customFields: [],
  priority: 'high',
  assigneeUserId: 'usr_1',
  creatorUserId: 'usr_2',
  parentIssueId: null,
  estimate: 5,
  dueDate: 1700000000,
  plannedStartDate: null,
  plannedFinishDate: null,
  plannedDurationMinutes: null,
  blocked: false,
  relationCount: 0,
  dependencyCount: 0,
  position: 100,
  revision: 0,
  labels: [
    {
      object: 'projects.label',
      id: 'lbl_1',
      tenantId: 'ten_abc',
      name: 'bug',
      color: '#ff0000',
      description: 'Bug reports',
      parentId: null,
      isGroup: false,
      createdAt: 1600000000,
      updatedAt: 1600000000,
    },
  ],
  commentCount: 2,
  subIssueCount: 0,
  startedAt: 1690000000,
  completedAt: null,
  canceledAt: null,
  createdAt: 1680000000,
  updatedAt: 1695000000,
}

describe('issueSchema', () => {
  it('issueSchema accepts a complete valid payload and infers the expected type', () => {
    const result = issueSchema.safeParse(validIssue)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(validIssue)
    }
  })

  it('issueSchema rejects a payload with the wrong object discriminator', () => {
    const invalid = { ...validIssue, object: 'wrong.issue' }
    const result = issueSchema.safeParse(invalid)
    expect(result.success).toBe(false)
  })

  it('issueSchema rejects a non-numeric timestamp', () => {
    const invalid = { ...validIssue, createdAt: '2026-09-03T00:00:00Z' }
    const result = issueSchema.safeParse(invalid)
    expect(result.success).toBe(false)
  })

  it('issueSchema accepts a tenant-defined workflow-state key as status', () => {
    const tenantDefined = { ...validIssue, status: 'awaiting-sign-off' }
    const result = issueSchema.safeParse(tenantDefined)
    expect(result.success).toBe(true)
  })

  it('issueSchema rejects an empty status value', () => {
    const invalid = { ...validIssue, status: '' }
    const result = issueSchema.safeParse(invalid)
    expect(result.success).toBe(false)
  })
})

describe('list envelope schemas', () => {
  it('the list envelope schema accepts total_count: null', () => {
    const listPayload = {
      object: 'list',
      data: [validIssue],
      has_more: false,
      total_count: null,
      url: '/v1/organizations/org_1/issues',
    }

    const envelopeResult = listEnvelopeSchema.safeParse(listPayload)
    expect(envelopeResult.success).toBe(true)
    if (envelopeResult.success) {
      expect(envelopeResult.data.total_count).toBeNull()
    }

    const typedResult = issueListSchema.safeParse(listPayload)
    expect(typedResult.success).toBe(true)
    if (typedResult.success) {
      expect(typedResult.data.total_count).toBeNull()
    }
  })
})

describe('enumerations', () => {
  it('ISSUE_STATUSES contains exactly the six kebab-case values in order', () => {
    expect(ISSUE_STATUSES).toEqual([
      'backlog',
      'todo',
      'in-progress',
      'in-review',
      'done',
      'canceled',
    ])
  })

  it('ISSUE_PRIORITIES contains exactly the five values, most urgent first', () => {
    expect(ISSUE_PRIORITIES).toEqual([
      'urgent',
      'high',
      'medium',
      'low',
      'none',
    ])
  })

  it('PROJECT_STATUSES contains the five expected values in order', () => {
    expect(PROJECT_STATUSES).toEqual([
      'planned',
      'active',
      'paused',
      'completed',
      'canceled',
    ])
  })

  it('PROJECT_HEALTHS contains no-signal first, then the three signals', () => {
    expect(PROJECT_HEALTHS).toEqual([
      'no-signal',
      'on-track',
      'at-risk',
      'off-track',
    ])
  })

  it('PROJECT_MEMBER_ROLES contains the three expected values in order', () => {
    expect(PROJECT_MEMBER_ROLES).toEqual(['lead', 'member', 'viewer'])
  })
})

describe('other schemas', () => {
  it('tenantSchema accepts a valid tenant payload', () => {
    const tenant = {
      object: 'projects.tenant',
      id: 'ten_1',
      organizationId: 'org_1',
      triageProjectId: 'prj_triage',
      createdAt: 1680000000,
      updatedAt: 1680000000,
    }
    const result = tenantSchema.safeParse(tenant)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(tenant)
    }
  })

  it('labelSchema accepts a valid label payload', () => {
    const label = {
      object: 'projects.label',
      id: 'lbl_1',
      tenantId: 'ten_1',
      name: 'frontend',
      color: '#3b82f6',
      description: null,
      createdAt: 1680000000,
      updatedAt: 1680000000,
    }
    const result = labelSchema.safeParse(label)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(label)
    }
  })

  it('commentSchema accepts a valid comment payload', () => {
    const comment = {
      object: 'projects.comment',
      id: 'cmt_1',
      tenantId: 'ten_1',
      issueId: 'iss_1',
      authorUserId: 'usr_1',
      body: 'Looking into this now.',
      createdAt: 1680000000,
      updatedAt: 1680000000,
    }
    const result = commentSchema.safeParse(comment)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(comment)
    }
  })

  it('issueEventSchema accepts a valid issue event payload', () => {
    const event = {
      object: 'projects.issue-event',
      id: 'evt_1',
      issueId: 'iss_1',
      actorUserId: 'usr_1',
      type: 'status_changed',
      fromValue: 'todo',
      toValue: 'in-progress',
      createdAt: 1680000000,
    }
    const result = issueEventSchema.safeParse(event)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(event)
    }
  })

  it('projectMemberSchema accepts a valid member payload', () => {
    const member = {
      object: 'projects.project-member',
      id: 'pm_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      role: 'lead',
      createdAt: 1680000000,
    }
    const result = projectMemberSchema.safeParse(member)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(member)
    }
  })

  it('projectSchema accepts a valid project payload', () => {
    const project = {
      object: 'projects.project',
      id: 'prj_1',
      tenantId: 'ten_1',
      name: 'Platform',
      key: 'PLAT',
      slug: 'platform',
      description: 'Platform engineering',
      leadUserId: 'usr_lead',
      leadMembershipId: null,
      status: 'active',
      health: 'on-track',
      priority: 'none',
      startDate: 1680000000,
      targetDate: 1700000000,
      startDatePrecision: 'day',
      targetDatePrecision: 'day',
      revision: 0,
      nextIssueNumber: 15,
      customerId: null,
      defaultWorkItemTypeId: null,
      position: 1,
      archivedAt: null,
      createdAt: 1680000000,
      updatedAt: 1685000000,
      memberCount: 5,
      updateCadence: 'off',
      updateStale: false,
      nextUpdateDue: null,
      customFields: [],
    }
    const result = projectSchema.safeParse(project)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(project)
    }
  })

  it('deletedSchema accepts tombstone shape', () => {
    const tombstone = {
      object: 'projects.issue',
      id: 'iss_123',
      deleted: true,
    }
    const result = deletedSchema.safeParse(tombstone)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(tombstone)
    }
  })
})

describe('developmentTrackingPolicySchema Docs enforcement', () => {
  const basePolicy = {
    object: 'projects.development-tracking-policy' as const,
    id: 'dtp_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    trackingMode: 'standard' as const,
    planPolicy: 'on-demand' as const,
    nativeTaskSync: false,
    briefPolicy: 'delegated-only' as const,
    reportPolicy: 'all-executions' as const,
    verificationPolicy: 'recommended' as const,
    docsImpactPolicy: 'required' as const,
    childResultVisibility: 'summary' as const,
    repositoryBootstrapPolicy: 'link-if-known' as const,
    transcriptCapture: 'off' as const,
    traceCapture: 'off' as const,
    liveCapture: DEFAULT_TAP_LEVEL,
    captureMainAgent: true,
    captureSubagents: true,
    transcriptRetentionDays: 30,
    traceRetentionDays: 30,
    captureToolPayloads: false,
    createdAt: 1680000000,
    updatedAt: 1680000000,
  }

  it('defaults Docs enforcement to advisory with the Tier 1 gate off', () => {
    const result = developmentTrackingPolicySchema.safeParse(basePolicy)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.docsEnforcementPolicy).toBe('advisory')
      expect(result.data.docsTier1Gate).toBe(false)
    }
  })

  it('preserves explicit required-for-health and Tier 1 gate opt-ins', () => {
    const result = developmentTrackingPolicySchema.safeParse({
      ...basePolicy,
      docsEnforcementPolicy: 'required-for-health',
      docsTier1Gate: true,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.docsEnforcementPolicy).toBe('required-for-health')
      expect(result.data.docsTier1Gate).toBe(true)
    }
  })
})

describe('labelSchema groups', () => {
  const base = {
    object: 'projects.label' as const,
    id: 'lbl_c',
    tenantId: 'ten_abc',
    name: 'High',
    color: '#ff0000',
    description: null,
    createdAt: 1,
    updatedAt: 1,
  }

  it('accepts older payloads without group fields', () => {
    const parsed = labelSchema.parse(base)
    expect(parsed.parentId).toBeUndefined()
    expect(parsed.isGroup).toBeUndefined()
  })

  it('keeps group membership', () => {
    const parsed = labelSchema.parse({ ...base, parentId: 'lbl_g' })
    expect(parsed.parentId).toBe('lbl_g')
  })
})

describe('decision schemas (04d)', () => {
  const sampleRevision = {
    object: 'projects.decision-revision' as const,
    id: 'rev_1',
    decisionId: 'dec_1',
    revision: 1,
    title: 'Use PostgreSQL',
    decisionMarkdown: 'We use PostgreSQL.',
    rationaleMarkdown: 'Because it is reliable.',
    contextMarkdown: 'Storage discussion.',
    alternatives: [{ option: 'MySQL', reason: 'Less feature rich' }],
    consequencesMarkdown: 'Good relational model.',
    verificationMarkdown: 'Ran test suite.',
    note: 'Initial revision',
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    createdAt: 1700000000,
  }

  const sampleDecision = {
    object: 'projects.decision' as const,
    id: 'dec_1',
    tenantId: 'ten_abc',
    runId: null,
    planId: 'plan_1',
    phaseId: null,
    stepId: null,
    title: 'Use PostgreSQL',
    kind: 'decision' as const,
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    decisionMarkdown: 'We use PostgreSQL.',
    rationaleMarkdown: 'Because it is reliable.',
    status: 'accepted' as const,
    supersededById: null,
    projectId: 'prj_1',
    number: 1,
    displayId: 'D01',
    planKey: 'PLAN-A',
    contextMarkdown: '',
    alternatives: [],
    consequencesMarkdown: '',
    verificationMarkdown: '',
    decidedAt: 1700000000,
    decidedByUserId: 'usr_1',
    decidedByExecutionId: null,
    provenance: 'native' as const,
    sourceRef: null,
    currentRevision: 1,
    createdAt: 1700000000,
    updatedAt: 1700000000,
  }

  it('validates decisionRevisionSchema', () => {
    const parsed = decisionRevisionSchema.parse(sampleRevision)
    expect(parsed.id).toBe('rev_1')
    expect(parsed.revision).toBe(1)
  })

  it('validates decisionHistorySchema', () => {
    const parsed = decisionHistorySchema.parse({
      revisions: [sampleRevision],
      supersedes: [],
      supersededBy: sampleDecision,
    })
    expect(parsed.revisions.length).toBe(1)
    expect(parsed.supersededBy?.id).toBe('dec_1')
  })

  it('validates decisionImpactSchema', () => {
    const parsed = decisionImpactSchema.parse({
      decisionId: 'dec_1',
      docs: [
        {
          type: 'doc',
          id: 'doc_1',
          label: 'Storage Guide',
          status: 'active',
          relation: 'governs',
        },
      ],
      briefs: [],
      issues: [
        {
          type: 'issue',
          id: 'iss_1',
          label: 'ENG-1 Database setup',
          status: 'in-progress',
          relation: 'implements',
        },
      ],
      goals: [],
      plans: [],
      phases: [],
      softwareEntities: [],
      codePaths: [
        {
          type: 'code-path',
          id: 'repo_1:src/db.ts',
          label: 'src/db.ts',
          status: null,
          relation: 'implements',
        },
      ],
      pullRequests: [],
      conflicts: [
        {
          type: 'decision',
          id: 'dec_2',
          label: 'Use MySQL',
          status: 'accepted',
          relation: 'conflicts-with',
        },
      ],
    })
    expect(parsed.decisionId).toBe('dec_1')
    expect(parsed.docs.length).toBe(1)
    expect(parsed.issues.length).toBe(1)
    expect(parsed.codePaths.length).toBe(1)
    expect(parsed.conflicts.length).toBe(1)
  })

  it('validates decisionCheckSchema', () => {
    const codes = [
      'conflicting-accepted',
      'supersede-chain-broken',
      'superseded-without-successor',
      'dangling-reference',
      'duplicate-source',
    ] as const

    for (const code of codes) {
      const parsed = decisionCheckSchema.parse({
        code,
        decisionId: 'dec_1',
        detail: `Detail for ${code}`,
      })
      expect(parsed.code).toBe(code)
    }
  })

  it('validates briefSchema with size, parentBriefId, and parentSections', () => {
    const parsed = briefSchema.parse({
      object: 'projects.brief',
      id: 'impbrf_1',
      tenantId: 'ten_1',
      runId: 'run_1',
      stepId: null,
      key: 'test-brief',
      title: 'Test Brief',
      bodyMarkdown: '# Test',
      objective: null,
      status: 'draft',
      scopePaths: ['src/'],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 0,
      size: 'small',
      parentBriefId: 'impbrf_parent',
      parentSections: ['Contracts', 'Implementation'],
      createdAt: 1000,
      updatedAt: 1000,
    })
    expect(parsed.size).toBe('small')
    expect(parsed.parentBriefId).toBe('impbrf_parent')
    expect(parsed.parentSections).toEqual(['Contracts', 'Implementation'])

    const defaulted = briefSchema.parse({
      object: 'projects.brief',
      id: 'impbrf_2',
      tenantId: 'ten_1',
      runId: 'run_1',
      stepId: null,
      key: 'test-brief-2',
      title: 'Test Brief 2',
      bodyMarkdown: '# Test',
      objective: null,
      status: 'draft',
      scopePaths: [],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 1,
      createdAt: 1000,
      updatedAt: 1000,
    })
    expect(defaulted.size).toBeNull()
    expect(defaulted.parentBriefId).toBeNull()
    expect(defaulted.parentSections).toEqual([])
  })
})

describe('verification contracts and reuse policy', () => {
  it('supports running and could-not-run check statuses', () => {
    expect(CHECK_STATUSES).toEqual([
      'pending',
      'running',
      'passed',
      'failed',
      'could-not-run',
      'skipped',
      'waived',
    ])
    expect(checkStatusSchema.parse('running')).toBe('running')
    expect(checkStatusSchema.parse('could-not-run')).toBe('could-not-run')
  })

  it('parses verification toolchain and verification reuse enum', () => {
    expect(
      verificationToolchainSchema.parse({
        node: 'v22.14.0',
        pnpm: '10.6.0',
        tsc: '5.9.3',
        vitest: null,
        platform: 'linux-x64',
      })
    ).toEqual({
      node: 'v22.14.0',
      pnpm: '10.6.0',
      tsc: '5.9.3',
      vitest: null,
      platform: 'linux-x64',
    })
    expect(verificationReuseSchema.parse('allowed')).toBe('allowed')
    expect(verificationReuseSchema.parse('never')).toBe('never')
    expect(verificationReuseSchema.safeParse('always').success).toBe(false)
  })

  it('parses verification evidence fields, optional fresh flag, and null defaults', () => {
    const base = {
      object: 'projects.verification' as const,
      id: 'verchk_1',
      tenantId: 'ten_1',
      runId: 'imprun_1',
      stepId: null,
      briefId: null,
      executionId: 'agex_1',
      name: 'unit tests',
      kind: 'unit-test' as const,
      level: 'worker' as const,
      command: 'pnpm test',
      status: 'passed' as const,
      summary: '12 passed',
      testCount: 12,
      failureCount: 0,
      durationMs: 420,
      externalUrl: null,
      verifiedAt: 1788400100,
      createdAt: 1788400000,
      updatedAt: 1788400100,
    }

    const withoutEvidence = verificationSchema.parse(base)
    expect(withoutEvidence.fingerprint).toBeNull()
    expect(withoutEvidence.machineId).toBeNull()
    expect(withoutEvidence.exitCode).toBeNull()
    expect(withoutEvidence.startedAt).toBeNull()
    expect(withoutEvidence.finishedAt).toBeNull()
    expect(withoutEvidence.toolchain).toBeNull()
    expect(withoutEvidence.outputDigest).toBeNull()
    expect('fresh' in withoutEvidence).toBe(false)

    const fingerprinted = verificationSchema.parse({
      ...base,
      fingerprint: 'sha256:fp1',
      machineId: 'mch_1',
      exitCode: 0,
      startedAt: 1788400090,
      finishedAt: 1788400100,
      toolchain: {
        node: 'v22.14.0',
        pnpm: '10.6.0',
        platform: 'linux-x64',
      },
      outputDigest: 'sha256:out1',
      fresh: true,
    })
    expect(fingerprinted.fingerprint).toBe('sha256:fp1')
    expect(fingerprinted.exitCode).toBe(0)
    expect(fingerprinted.fresh).toBe(true)

    expect(
      verificationSchema.safeParse({
        ...base,
        exitCode: 1.5,
      }).success
    ).toBe(false)
  })

  it('defaults verificationReuse to allowed and preserves never', () => {
    const basePolicy = {
      object: 'projects.development-tracking-policy' as const,
      id: 'dtp_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      trackingMode: 'standard' as const,
      planPolicy: 'on-demand' as const,
      nativeTaskSync: false,
      briefPolicy: 'delegated-only' as const,
      reportPolicy: 'all-executions' as const,
      verificationPolicy: 'recommended' as const,
      docsImpactPolicy: 'required' as const,
      childResultVisibility: 'summary' as const,
      repositoryBootstrapPolicy: 'link-if-known' as const,
      transcriptCapture: 'off' as const,
      traceCapture: 'off' as const,
      liveCapture: DEFAULT_TAP_LEVEL,
      captureMainAgent: true,
      captureSubagents: true,
      transcriptRetentionDays: 30,
      traceRetentionDays: 30,
      captureToolPayloads: false,
      createdAt: 1680000000,
      updatedAt: 1680000000,
    }

    expect(
      developmentTrackingPolicySchema.parse(basePolicy).verificationReuse
    ).toBe('allowed')
    expect(
      developmentTrackingPolicySchema.parse({
        ...basePolicy,
        verificationReuse: 'never',
      }).verificationReuse
    ).toBe('never')
  })
})
