import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  releaseUnits: vi.fn(),
  changeEntries: vi.fn(),
  candidates: vi.fn(),
  devLinks: vi.fn(),
  resolveForProject: vi.fn(),
  activeFreeze: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    releaseUnit: { findMany: mocks.releaseUnits },
    changeEntry: { findMany: mocks.changeEntries },
    release: { findMany: mocks.candidates },
    workItemDevelopmentLink: { findMany: mocks.devLinks },
  },
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
}))
vi.mock('../release-freeze.js', () => ({
  activeFreeze: mocks.activeFreeze,
}))

import {
  missingChangesetNotices,
  releaseStateLine,
} from '../release-notices.js'

describe('missingChangesetNotices (I41)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.changeEntries.mockResolvedValue([])
    mocks.resolveForProject.mockResolvedValue({ data: [], error: null })
  })

  it('matches changed paths by longest sourcePath prefix and repositoryId and emits verbatim notice', async () => {
    mocks.releaseUnits.mockResolvedValue([
      {
        id: 'u_root',
        tagPrefix: 'monorepo',
        packageName: null,
        sourcePath: '.',
        repositoryId: 'repo_1',
      },
      {
        id: 'u_billing',
        tagPrefix: 'billing',
        packageName: '@876/billing',
        sourcePath: 'apps/billing',
        repositoryId: 'repo_1',
      },
      {
        id: 'u_other_repo',
        tagPrefix: 'other',
        packageName: '@876/other',
        sourcePath: 'apps/billing',
        repositoryId: 'repo_2',
      },
    ])

    const result = await missingChangesetNotices({
      organizationId: 'org_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      repositoryId: 'repo_1',
      executionId: 'exe_1',
      changedPaths: ['apps/billing/src/invoice.ts', 'apps/billing/src/tax.ts'],
    })

    expect(result.required).toBe(false)
    expect(result.notices).toEqual([
      {
        releaseUnitId: 'u_billing',
        unit: '@876/billing',
        fileCount: 2,
        required: false,
        message:
          'Release note missing: you changed @876/billing (2 files) without a changeset. Add one with `pnpm changeset`, or call projects_write resource change_entry action create. Skip this for tests, docs or refactors with no visible effect.',
      },
    ])
  })

  it('suppresses notice when a changeset file or Execution ChangeEntry is present', async () => {
    mocks.releaseUnits.mockResolvedValue([
      {
        id: 'u_billing',
        tagPrefix: 'billing',
        packageName: '@876/billing',
        sourcePath: 'apps/billing',
        repositoryId: 'repo_1',
      },
    ])

    const withChangeset = await missingChangesetNotices({
      organizationId: 'org_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      changedPaths: ['apps/billing/src/invoice.ts', '.changeset/fix-tax.md'],
    })
    expect(withChangeset.notices).toEqual([])

    mocks.changeEntries.mockResolvedValue([{ releaseUnitId: 'u_billing' }])
    const withEntry = await missingChangesetNotices({
      organizationId: 'org_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      executionId: 'exe_1',
      changedPaths: ['apps/billing/src/invoice.ts'],
    })
    expect(withEntry.notices).toEqual([])
  })

  it('marks notice required when releases.requireChangesetOnExecution is true', async () => {
    mocks.releaseUnits.mockResolvedValue([
      {
        id: 'u_invoice',
        tagPrefix: 'invoice',
        packageName: null,
        sourcePath: 'services/invoice',
        repositoryId: null,
      },
    ])
    mocks.resolveForProject.mockResolvedValue({
      data: [
        {
          key: 'releases.requireChangesetOnExecution',
          value: true,
          source: 'project',
        },
      ],
      error: null,
    })

    const result = await missingChangesetNotices({
      organizationId: 'org_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      changedPaths: ['services/invoice/index.ts'],
    })
    expect(result.required).toBe(true)
    expect(result.notices[0]?.required).toBe(true)
  })
})

describe('releaseStateLine (I42)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.candidates.mockResolvedValue([])
    mocks.activeFreeze.mockResolvedValue({ data: null, error: null })
    mocks.devLinks.mockResolvedValue([])
    mocks.releaseUnits.mockResolvedValue([])
  })

  it('combines candidate release, active deploy freeze, and open adoption issue onto one line', async () => {
    mocks.candidates.mockResolvedValue([
      {
        version: '0.4.0',
        releaseUnit: { tagPrefix: 'api', packageName: '@876/api' },
      },
    ])
    mocks.activeFreeze.mockResolvedValue({
      data: {
        mode: 'block',
        until: Date.parse('2026-11-20T00:00:00Z') / 1000,
        reason: 'holiday blackout',
        scope: 'project',
      },
      error: null,
    })
    mocks.devLinks.mockResolvedValue([
      {
        externalId: 'adopt:u_api:u_core',
        metadata: { targetVersion: '0.2.0' },
        workItem: { identifier: 'PRJ-42', title: 'Adopt @876/core 0.2.0' },
      },
    ])
    mocks.releaseUnits.mockResolvedValue([
      { id: 'u_core', tagPrefix: 'core', packageName: '@876/core' },
    ])

    const line = await releaseStateLine('org_1', 'ten_1', 'prj_1')
    expect(line).toBe(
      'Releases: @876/api 0.4.0 is a candidate awaiting publish; deploy freeze until 2026-11-20 (holiday blackout); adopt @876/core 0.2.0 (PRJ-42).'
    )
    expect(line).not.toContain('\n')
  })
})
