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
import type { ChangeEntry, Release, ReleaseUnit } from '@876/projects/contracts'
import {
  ReleaseDetailView,
  type ReleaseDeploymentWithSmoke,
} from './release-detail-view.js'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

const UNIT: ReleaseUnit = {
  object: 'projects.release_unit',
  id: 'unit_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  softwareEntityId: 'sw_1',
  packageName: '@876/api',
  repositoryId: null,
  sourcePath: 'apps/api',
  distribution: 'container',
  tagPrefix: 'api-v',
  publicChangelog: false,
  releasePolicy: 'manual',
  deployConfig: null,
  notesTemplate: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

const RELEASE: Release = {
  object: 'projects.release',
  id: 'rel_2',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  releaseUnitId: 'unit_1',
  name: '0.2.1',
  description: null,
  version: '0.2.1',
  channel: 'stable',
  status: 'released',
  commitSha: '1234567890abcdef',
  tag: 'api-v0.2.1',
  buildNumber: 12,
  artifact: {
    kind: 'build',
    location: 'ghcr.io/876/api:0.2.1',
    sha256: 'abc123',
    builtAt: 1700000100,
    builder: { machine: 'ci', actor: 'bot' },
    migrations: ['prisma/migrations/001_init.sql'],
  },
  billOfMaterials: [
    {
      package: '@876/sdk',
      version: '0.4.0',
      source: 'workspace',
      commit: '1234567890ab',
    },
    {
      package: 'zod',
      version: '3.24.0',
      source: 'registry',
      commit: null,
    },
  ],
  standardsSnapshot: { hotfixCommitsNotOnMain: 2 },
  notes: {
    changelog: '### Fixed\n- Hotfix auth header',
    store: 'Bug fixes and stability improvements.',
    draft: true,
    genericStoreText: true,
  },
  approvedByUserId: null,
  approvedAt: null,
  publishedAt: 1700000150,
  startDate: null,
  releaseDate: null,
  releasedAt: 1700000200,
  revision: 3,
  createdAt: 1700000100,
  updatedAt: 1700000200,
}

const ENTRY: ChangeEntry = {
  object: 'projects.change_entry',
  id: 'chg_1',
  releaseUnitId: 'unit_1',
  releaseId: 'rel_2',
  bump: 'patch',
  category: 'fixed',
  summary: 'Preserve auth header on proxy redirect',
  userVisible: true,
  breaking: false,
  migration: null,
  source: 'pr',
  commitSha: '1234567',
  pullRequestUrl: 'https://github.com/org/repo/pull/99',
  issueId: 'iss_1',
  executionId: null,
  createdByUserId: 'usr_1',
  createdByExecutionId: null,
  createdAt: 1700000100,
}

const PROD_DEPLOY: ReleaseDeploymentWithSmoke = {
  object: 'projects.deployment',
  id: 'dep_prod',
  releaseId: 'rel_2',
  environment: 'production',
  edition: 'cloud',
  provider: 'vercel',
  providerDeployId: 'dpl_1',
  url: 'https://api.example.com',
  status: 'succeeded',
  actorUserId: 'usr_1',
  actorExecutionId: null,
  replacesDeploymentId: null,
  startedAt: 1700000300,
  finishedAt: 1700000350,
  verificationId: null,
  createdAt: 1700000300,
  updatedAt: 1700000350,
  smokeStatus: 'failed',
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ReleaseDetailView', () => {
  it('links to the editor only for managers of unreleased records', () => {
    const draft: Release = { ...RELEASE, status: 'draft' }
    const { rerender } = render(
      <ReleaseDetailView projectId="prj_1" release={draft} />
    )
    expect(
      screen.queryByRole('link', { name: 'Edit' })
    ).not.toBeInTheDocument()

    rerender(
      <ReleaseDetailView projectId="prj_1" release={draft} canManageRelease />
    )
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/projects/prj_1/releases/rel_2/edit'
    )

    rerender(
      <ReleaseDetailView projectId="prj_1" release={RELEASE} canManageRelease />
    )
    expect(
      screen.queryByRole('link', { name: 'Edit' })
    ).not.toBeInTheDocument()
  })

  it('renders sections, migrations notice, hotfix badge, BOM sources, verify command copy, and notes tabs', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })

    render(
      <ReleaseDetailView
        projectId="prj_1"
        release={RELEASE}
        unit={UNIT}
        unitName="@876/api"
        changeEntries={[ENTRY]}
        deploymentRecords={[PROD_DEPLOY]}
        pullRequests={[]}
        issues={[{ id: 'iss_1', identifier: 'PRJ-9', title: 'Auth redirect' }]}
        activity={[
          {
            id: 'act_1',
            eventType: 'release.status_changed',
            summary: 'status changed: candidate → released',
            createdAt: 1700000200,
          },
        ]}
        rollbackTargetVersion="0.2.0"
        canPromoteDeployments={true}
      />
    )

    expect(
      screen.getByText('Hotfix: 2 commits not on main')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'This release includes 1 migrations. Run them before the service deploy.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('workspace')).toBeInTheDocument()
    expect(screen.getByText('registry')).toBeInTheDocument()
    expect(screen.getByText('Smoke failed')).toBeInTheDocument()
    expect(
      screen.getByText('status changed: candidate → released')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'PRJ-9 Auth redirect' })
    ).toBeInTheDocument()
    expect(screen.queryByText('Known regressions')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy verify command' }))
    expect(writeText).toHaveBeenCalledWith(
      'eight76 release verify @876/api 0.2.1'
    )

    fireEvent.click(screen.getByRole('tab', { name: /Store/ }))
    await waitFor(() => {
      expect(screen.getByText('37 / 4000 characters')).toBeInTheDocument()
    })
    expect(
      screen.getByLabelText('No user-visible changes; use the generic line')
    ).toBeChecked()
  })

  it('opens Rollback dialog on production deployment and submits to rollback API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          deployment: { id: 'dep_rb' },
          targetRelease: { id: 'rel_1', version: '0.2.0' },
          rolledBackDeploymentId: 'dep_prod',
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <ReleaseDetailView
        projectId="prj_1"
        release={RELEASE}
        unit={UNIT}
        unitName="@876/api"
        deploymentRecords={[PROD_DEPLOY]}
        rollbackTargetVersion="0.2.0"
        canPromoteDeployments={true}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Roll back to 0.2.0' }))
    expect(
      screen.getByText(
        "Redeploy 0.2.0's build to production. Nothing is rebuilt."
      )
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Reason'), {
      target: { value: 'Smoke check failed' },
    })
    fireEvent.click(screen.getByLabelText('Also withdraw 0.2.1'))

    const buttons = screen.getAllByRole('button', {
      name: 'Roll back to 0.2.0',
    })
    fireEvent.click(buttons[buttons.length - 1]!)

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects/prj_1/release-units/unit_1/rollback',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            environment: 'production',
            toVersion: '0.2.0',
            reason: 'Smoke check failed',
            withdraw: true,
          }),
        })
      )
    })
  })

  it('edits, saves, and approves release notes when permitted', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            revision: 2,
            notes: {
              public: {
                body: 'In this release: faster login.',
                state: 'draft',
              },
            },
            warnings: [],
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            revision: 3,
            notes: {
              public: {
                body: 'In this release: faster login.',
                state: 'approved',
              },
            },
          },
        }),
      })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <ReleaseDetailView
        projectId="prj_1"
        release={{
          ...RELEASE,
          status: 'candidate',
          revision: 1,
          notes: {
            store: {
              apple: { en: 'Apple store notes' },
              google: { en: 'Google notes' },
              state: 'draft',
              generic: false,
            },
          },
        }}
        unit={UNIT}
        canPublishReleases={true}
      />
    )

    fireEvent.click(screen.getByRole('tab', { name: /Public/ }))
    fireEvent.change(screen.getByLabelText('Public notes'), {
      target: { value: 'In this release: faster login.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save notes' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects/prj_1/releases/rel_2/notes',
        expect.objectContaining({ method: 'PATCH' })
      )
    })

    fireEvent.click(
      screen.getByRole('button', { name: 'Approve public notes' })
    )
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects/prj_1/releases/rel_2/notes/public/approve',
        expect.objectContaining({ method: 'POST' })
      )
    })

    fireEvent.click(screen.getByRole('tab', { name: /Store/ }))
    expect(screen.getByText('17 / 4000 characters')).toBeInTheDocument()
    expect(screen.getByText('12 / 500 characters')).toBeInTheDocument()
  })

  it('hides the Approve notes button without releases.publish permission', () => {
    render(
      <ReleaseDetailView
        projectId="prj_1"
        release={{ ...RELEASE, status: 'candidate', notes: null }}
        unit={UNIT}
        canPublishReleases={false}
      />
    )
    expect(
      screen.queryByRole('button', { name: /Approve .* notes/ })
    ).not.toBeInTheDocument()
  })

  it('renders Known regressions card when regressions exist', () => {
    render(
      <ReleaseDetailView
        projectId="prj_1"
        release={RELEASE}
        unit={UNIT}
        unitName="@876/api"
        regressions={[
          {
            id: 'iss_bug_1',
            identifier: 'PRJ-42',
            title: 'Checkout rounds down on zero tax',
            status: 'todo',
          },
        ]}
        canEditIssues={true}
      />
    )

    expect(screen.getByText('Known regressions')).toBeInTheDocument()
    expect(
      screen.getByRole('link', {
        name: 'PRJ-42 Checkout rounds down on zero tax',
      })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlink' })).toBeInTheDocument()
  })
})
