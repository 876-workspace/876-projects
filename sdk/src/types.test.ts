import { describe, expect, it } from 'vitest'

import { issueSchema, verificationSchema, type Issue } from './types.js'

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
  percentComplete: null,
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

  it('issueSchema rejects an empty status value', () => {
    const invalid = { ...validIssue, status: '' }
    const result = issueSchema.safeParse(invalid)
    expect(result.success).toBe(false)
  })
})

describe('verification contracts and reuse policy', () => {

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
})
