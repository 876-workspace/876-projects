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
  Release,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects/contracts'
import { ReleaseUnitView } from './release-unit-view.js'

const UNIT: ReleaseUnit = {
  object: 'projects.release_unit',
  id: 'unit_sdk',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  softwareEntityId: 'sw_sdk',
  packageName: '@876/sdk',
  repositoryId: null,
  sourcePath: 'sdk',
  distribution: 'npm',
  tagPrefix: 'sdk-v',
  publicChangelog: false,
  releasePolicy: 'manual',
  deployConfig: null,
  notesTemplate: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

const CONSUMER_CURRENT_UNIT: ReleaseUnit = {
  ...UNIT,
  id: 'unit_cli',
  packageName: '@876/cli',
}

const CONSUMER_BEHIND_UNIT: ReleaseUnit = {
  ...UNIT,
  id: 'unit_web',
  projectId: 'prj_2',
  packageName: '@876/web',
}

const RELEASE_020: Release = {
  object: 'projects.release',
  id: 'rel_2',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  releaseUnitId: 'unit_sdk',
  name: '0.2.0',
  description: null,
  version: '0.2.0',
  channel: 'stable',
  status: 'released',
  commitSha: 'deadbeef',
  tag: 'sdk-v0.2.0',
  buildNumber: 2,
  artifact: null,
  billOfMaterials: null,
  standardsSnapshot: null,
  notes: { public: 'Breaking: dropped legacy auth client.' },
  approvedByUserId: null,
  approvedAt: null,
  publishedAt: 1700000200,
  startDate: null,
  releaseDate: null,
  releasedAt: 1700000200,
  revision: 1,
  createdAt: 1700000200,
  updatedAt: 1700000200,
}

const STATUS: ReleaseUnitStatus = {
  unit: UNIT,
  pending: [],
  proposedVersion: '0.2.1',
  readiness: { state: 'ready', items: [] },
  consumers: [
    {
      unit: CONSUMER_CURRENT_UNIT,
      installedVersion: '0.2.0',
      behind: 0,
      breakingAvailable: false,
    },
    {
      unit: CONSUMER_BEHIND_UNIT,
      installedVersion: '0.1.0',
      behind: 2,
      breakingAvailable: true,
    },
  ],
  current: [
    {
      environment: 'production',
      edition: 'none',
      version: '0.2.0',
      releaseId: 'rel_2',
      deployment: {
        object: 'projects.deployment',
        id: 'dep_1',
        releaseId: 'rel_2',
        environment: 'production',
        edition: 'none',
        provider: 'other',
        providerDeployId: null,
        url: null,
        status: 'succeeded',
        actorUserId: 'usr_1',
        actorExecutionId: null,
        replacesDeploymentId: null,
        startedAt: 1700000250,
        finishedAt: 1700000260,
        verificationId: null,
        createdAt: 1700000250,
        updatedAt: 1700000260,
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

describe('ReleaseUnitView', () => {
  it('renders header, Used by / behind consumers, Uses, Changelog tab, and impact Goal creation', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { id: 'goal_1', name: 'Upgrade consumers of @876/sdk' },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <ReleaseUnitView
        projectId="prj_1"
        unit={UNIT}
        status={STATUS}
        releases={[RELEASE_020]}
        consumers={[
          {
            unit: CONSUMER_CURRENT_UNIT,
            installedVersion: '0.2.0',
            behind: 0,
            breakingAvailable: false,
            projectName: 'Core',
          },
          {
            unit: CONSUMER_BEHIND_UNIT,
            installedVersion: '0.1.0',
            behind: 2,
            breakingAvailable: true,
            projectName: 'Web App',
          },
        ]}
        uses={[
          {
            id: 'rel_up',
            projectId: 'prj_0',
            projectName: 'Shared Core',
            unitId: 'unit_core',
            unitName: '@876/core',
            relationType: 'consumes',
          },
        ]}
        canCreateGoal={true}
      />
    )

    expect(
      screen.getByText('@876/sdk · 0.2.0 · in production 0.2.0')
    ).toBeInTheDocument()
    expect(screen.getByText('Used by')).toBeInTheDocument()
    expect(screen.getByText('Uses')).toBeInTheDocument()
    expect(screen.getByText('Current')).toBeInTheDocument()
    expect(screen.getByText('Breaking update available')).toBeInTheDocument()
    expect(screen.getByText('@876/core')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Changelog' }))
    expect(
      screen.getByText('Breaking: dropped legacy auth client.')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Who this affects' }))
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Who this affects' })
      ).toBeInTheDocument()
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Create coordinated Goal' })
    )

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/goals',
        expect.objectContaining({ method: 'POST' })
      )
    })
  })
})
