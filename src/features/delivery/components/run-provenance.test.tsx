import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  RunDevelopmentPanel,
  RunVerificationPanel,
} from './run-detail-panels'
import type { DeliveryRunDetail } from '@/types/delivery-run-detail'

const mockRun = {
  object: 'projects.run' as const,
  id: 'run_1',
  tenantId: 'org_1',
  projectId: 'prj_1',
  issueId: 'iss_1',
  workflowStateId: 'ws_1',
  status: 'active' as const,
  attemptNumber: 1,
  startedAt: 100,
  completedAt: null,
  stoppedAt: null,
  summary: 'Attempt implementation',
  createdByUserId: 'user_1',
  createdAt: 100,
  updatedAt: 100,
}

const mockDevelopment = {
  data: {
    object: 'list',
    data: [
      {
        object: 'development-link',
        id: 'link_pr_1',
        tenantId: 'org_1',
        workItemId: 'iss_1',
        runId: 'run_1',
        executionId: null,
        repositoryId: 'repo_1',
        codePullRequestId: 'cpr_1',
        kind: 'pull-request',
        url: 'https://github.com/org/repo/pull/42',
        label: 'org/repo#42',
        externalId: '42',
        state: 'open',
        tier: 'closing',
        referenceSource: null,
        metadata: {
          repoFullName: 'org/repo',
          targetBranch: 'main',
          checkSummary: '3 of 3 checks passed',
        },
        createdAt: 100,
        updatedAt: 100,
      },
      {
        object: 'development-link',
        id: 'link_br_1',
        tenantId: 'org_1',
        workItemId: 'iss_1',
        runId: 'run_1',
        executionId: null,
        repositoryId: 'repo_1',
        codePullRequestId: null,
        kind: 'branch',
        url: 'https://github.com/org/repo/tree/feat-branch',
        label: 'feat-branch',
        externalId: 'feat-branch',
        state: null,
        tier: null,
        referenceSource: null,
        metadata: {
          repoFullName: 'org/repo',
          branchName: 'feat-branch',
        },
        createdAt: 100,
        updatedAt: 100,
      },
    ],
    has_more: false,
  },
  error: null,
}

const mockExecutions = {
  data: {
    object: 'list',
    data: [],
    has_more: false,
  },
  error: null,
}

describe('Run provenance and GitHub evidence', () => {
  it('shows repository, branch, PRs, checks and merge state compactly on RunDevelopmentPanel', () => {
    render(
      <RunDevelopmentPanel
        detail={{
          run: mockRun as unknown as DeliveryRunDetail['run'],
          development: mockDevelopment as unknown as DeliveryRunDetail['development'],
          executions: mockExecutions as unknown as DeliveryRunDetail['executions'],
        }}
      />
    )

    expect(screen.getByText('Run provenance')).toBeInTheDocument()
    expect(screen.getByText('org/repo')).toBeInTheDocument()
    expect(screen.getAllByText('feat-branch').length).toBe(2)
    expect(screen.getAllByText('org/repo#42').length).toBe(2)
    expect(screen.getByText('[open]')).toBeInTheDocument()
    expect(screen.getByText('3 of 3 checks passed')).toBeInTheDocument()
  })

  it('displays external check evidence labelled as GitHub evidence in RunVerificationPanel', () => {
    const mockChecks = {
      data: {
        object: 'list',
        data: [
          {
            object: 'verification',
            id: 'v_internal',
            tenantId: 'org_1',
            runId: 'run_1',
            stepId: null,
            briefId: null,
            executionId: null,
            name: 'Unit tests',
            kind: 'automated',
            level: 'unit',
            command: 'pnpm test',
            status: 'passed',
            summary: '10 passed',
            testCount: 10,
            failureCount: 0,
            durationMs: 1200,
            externalUrl: null,
            evidenceProvenance: null,
            verifiedAt: 100,
            createdAt: 100,
            updatedAt: 100,
          },
          {
            object: 'verification',
            id: 'v_external',
            tenantId: 'org_1',
            runId: 'run_1',
            stepId: null,
            briefId: null,
            executionId: null,
            name: 'GitHub checks',
            kind: 'github-checks',
            level: 'external',
            command: null,
            status: 'passed',
            summary: '5 GitHub checks passed on abcdef1',
            testCount: 5,
            failureCount: 0,
            durationMs: null,
            externalUrl: 'https://github.com/org/repo/pull/42',
            evidenceProvenance: 'external',
            verifiedAt: 100,
            createdAt: 100,
            updatedAt: 100,
          },
        ],
        has_more: false,
      },
      error: null,
    }

    const mockCriteria = {
      data: {
        object: 'list',
        data: [],
        has_more: false,
      },
      error: null,
    }

    render(
      <RunVerificationPanel
        detail={{
          checks: mockChecks as unknown as DeliveryRunDetail['checks'],
          criteria: mockCriteria as unknown as DeliveryRunDetail['criteria'],
        }}
      />
    )

    expect(screen.getByText(/Unit tests · passed/)).toBeInTheDocument()
    expect(screen.getByText(/GitHub checks · passed/)).toBeInTheDocument()
    expect(screen.getByText('GitHub evidence')).toBeInTheDocument()
  })
})
