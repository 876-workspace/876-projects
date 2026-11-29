/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ChangeEntry,
  Release,
  ReleaseDetail,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects/contracts'
import { ReleasesView } from './releases-view.js'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

const UNIT_WEB: ReleaseUnit = {
  object: 'projects.release_unit',
  id: 'unit_web',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  softwareEntityId: 'sw_web',
  packageName: '@876/web',
  repositoryId: null,
  sourcePath: 'apps/web',
  distribution: 'netlify',
  tagPrefix: 'web-v',
  publicChangelog: false,
  releasePolicy: 'manual',
  deployConfig: null,
  notesTemplate: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

const UNIT_SDK: ReleaseUnit = {
  ...UNIT_WEB,
  id: 'unit_sdk',
  softwareEntityId: 'sw_sdk',
  packageName: '@876/sdk',
  tagPrefix: 'sdk-v',
  publicChangelog: false,
}

const PENDING_ENTRY: ChangeEntry = {
  object: 'projects.change_entry',
  id: 'chg_1',
  releaseUnitId: 'unit_web',
  releaseId: null,
  bump: 'minor',
  category: 'added',
  summary: 'Add release comparison drawer',
  userVisible: true,
  breaking: false,
  migration: null,
  source: 'pr',
  commitSha: 'abc1234',
  pullRequestUrl: 'https://github.com/org/repo/pull/12',
  issueId: null,
  executionId: null,
  createdByUserId: 'usr_1',
  createdByExecutionId: null,
  createdAt: 1700000100,
}

const RELEASE_CANDIDATE: Release = {
  object: 'projects.release',
  id: 'rel_2',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  releaseUnitId: 'unit_web',
  name: '0.2.0',
  description: null,
  version: '0.2.0',
  channel: 'stable',
  status: 'candidate',
  commitSha: 'deadbeef1234',
  tag: 'web-v0.2.0',
  buildNumber: 2,
  artifact: null,
  billOfMaterials: null,
  standardsSnapshot: null,
  notes: null,
  approvedByUserId: null,
  approvedAt: null,
  publishedAt: null,
  startDate: null,
  releaseDate: null,
  releasedAt: null,
  revision: 1,
  createdAt: 1700000200,
  updatedAt: 1700000200,
}

const RELEASE_SHIPPED: Release = {
  ...RELEASE_CANDIDATE,
  id: 'rel_1',
  name: '0.1.0',
  version: '0.1.0',
  status: 'released',
  tag: 'web-v0.1.0',
  releasedAt: 1700000050,
  createdAt: 1700000050,
}

const STATUS_WEB: ReleaseUnitStatus = {
  unit: UNIT_WEB,
  pending: [PENDING_ENTRY],
  proposedVersion: '0.2.0',
  readiness: { state: 'ready', items: [] },
  consumers: [],
  current: [
    {
      environment: 'production',
      edition: 'cloud',
      version: '0.1.0',
      releaseId: 'rel_1',
      deployment: {
        object: 'projects.deployment',
        id: 'dep_1',
        releaseId: 'rel_1',
        environment: 'production',
        edition: 'cloud',
        provider: 'netlify',
        providerDeployId: null,
        url: 'https://app.example.com',
        status: 'succeeded',
        actorUserId: 'usr_1',
        actorExecutionId: null,
        replacesDeploymentId: null,
        startedAt: 1700000060,
        finishedAt: 1700000070,
        verificationId: null,
        createdAt: 1700000060,
        updatedAt: 1700000070,
      },
    },
  ],
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ReleasesView', () => {
  it('renders the empty state and hides Prepare release without releases.manage', () => {
    render(
      <ReleasesView
        projectId="prj_1"
        units={[UNIT_WEB]}
        selectedUnitId="unit_web"
        unitStatus={{ ...STATUS_WEB, pending: [], current: [] }}
        initialReleases={[]}
        canManageReleases={false}
      />
    )

    expect(
      screen.getByText(/Nothing released yet\. Releases appear here/)
    ).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Unit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Prepare release' })).toBeNull()
  })

  it('renders one unit table with status badges, readiness pill details, and pending section', () => {
    render(
      <ReleasesView
        projectId="prj_1"
        units={[UNIT_WEB]}
        selectedUnitId="unit_web"
        unitStatus={STATUS_WEB}
        initialReleases={[RELEASE_CANDIDATE, RELEASE_SHIPPED]}
        changeCountsByReleaseId={{ rel_2: 3, rel_1: 5 }}
        readinessByReleaseId={{
          rel_2: {
            state: 'advisory',
            advisories: 1,
            blocking: 0,
            items: [{ key: 'docs', status: 'advisory', detail: '1 gap' }],
          },
        }}
        freeze={{ until: '2026-12-01', reason: 'Year-end freeze' }}
        canManageReleases={true}
      />
    )

    expect(
      screen.getByText('Deploys frozen until 2026-12-01: Year-end freeze')
    ).toBeInTheDocument()
    expect(screen.getByText('Not released yet')).toBeInTheDocument()
    expect(screen.getByText('Add release comparison drawer')).toBeInTheDocument()
    expect(screen.getByText('Candidate')).toBeInTheDocument()
    expect(
      screen.getByText('Released', { selector: '.projects-status-pill span' })
    ).toBeInTheDocument()
    expect(screen.getByText('cloud')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Prepare release' })).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: '1 advisories' }))
    expect(
      screen.getByText('Documentation gaps on changed paths')
    ).toBeInTheDocument()
  })

  it('renders unit switcher when several units exist and fetches unit status on switch', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            unit: UNIT_SDK,
            pending: [],
            proposedVersion: '0.1.0',
            consumers: [],
            current: [],
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { data: [] },
        }),
      })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <ReleasesView
        projectId="prj_1"
        units={[UNIT_WEB, UNIT_SDK]}
        selectedUnitId="unit_web"
        unitStatus={STATUS_WEB}
        initialReleases={[RELEASE_SHIPPED]}
        canManageReleases={true}
      />
    )

    const select = screen.getByLabelText('Unit')
    fireEvent.change(select, { target: { value: 'unit_sdk' } })

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects/prj_1/release-units/unit_sdk/status'
      )
    })
  })

  it('opens Compare drawer when two releases are selected', async () => {
    const d1: ReleaseDetail = {
      ...RELEASE_SHIPPED,
      readiness: { state: 'ready', items: [] },
      changeEntries: [],
      deployments: [],
    }
    const d2: ReleaseDetail = {
      ...RELEASE_CANDIDATE,
      readiness: { state: 'ready', items: [] },
      changeEntries: [PENDING_ENTRY],
      deployments: [],
    }
    render(
      <ReleasesView
        projectId="prj_1"
        units={[UNIT_WEB]}
        selectedUnitId="unit_web"
        unitStatus={STATUS_WEB}
        initialReleases={[RELEASE_CANDIDATE, RELEASE_SHIPPED]}
        preloadedDetailsById={{ rel_1: d1, rel_2: d2 }}
        canManageReleases={false}
      />
    )

    fireEvent.click(screen.getByLabelText('Select 0.1.0 to compare'))
    fireEvent.click(screen.getByLabelText('Select 0.2.0 to compare'))
    fireEvent.click(screen.getByRole('button', { name: 'Compare selected' }))

    await waitFor(() => {
      expect(screen.getByText('@876/web: 0.1.0 → 0.2.0')).toBeInTheDocument()
    })
    expect(
      screen.getAllByText('Add release comparison drawer').length
    ).toBeGreaterThanOrEqual(1)
  })
})
