/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { CurrentDeployments, ReleaseDetail } from '@876/projects/contracts'
import { DeployedReportView } from './deployed-report-view.js'

const PROD_ITEM: CurrentDeployments['items'][number] = {
  projectId: 'prj_1',
  releaseUnitId: 'unit_1',
  unit: 'web-v',
  packageName: '@876/web',
  version: '0.1.0',
  releaseId: 'rel_1',
  deployment: {
    object: 'projects.deployment',
    id: 'dep_prod',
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
    startedAt: 1700000100,
    finishedAt: 1700000150,
    verificationId: null,
    createdAt: 1700000100,
    updatedAt: 1700000150,
  },
}

const STAGING_ITEM: CurrentDeployments['items'][number] = {
  ...PROD_ITEM,
  version: '0.2.0',
  releaseId: 'rel_2',
  deployment: {
    ...PROD_ITEM.deployment,
    id: 'dep_stg',
    releaseId: 'rel_2',
    environment: 'staging',
  },
}

const BASE_RELEASE: Omit<ReleaseDetail, 'id' | 'version'> = {
  object: 'projects.release',
  readiness: { state: 'ready', items: [] },
  tenantId: 'ten_1',
  projectId: 'prj_1',
  releaseUnitId: 'unit_1',
  name: 'release',
  description: null,
  channel: 'stable',
  status: 'released',
  commitSha: 'abc',
  tag: null,
  buildNumber: 1,
  artifact: null,
  billOfMaterials: null,
  standardsSnapshot: null,
  notes: null,
  approvedByUserId: null,
  approvedAt: null,
  publishedAt: null,
  startDate: null,
  releaseDate: null,
  releasedAt: 1700000100,
  revision: 1,
  createdAt: 1700000100,
  updatedAt: 1700000100,
  changeEntries: [],
  deployments: [],
}

afterEach(() => {
  cleanup()
})

describe('DeployedReportView', () => {
  it('renders freeze banner, KPI summary, Trend, current table, staging-to-prod compare, and shipped tab filters', async () => {
    const { container } = render(
      <DeployedReportView
        items={[PROD_ITEM, STAGING_ITEM]}
        projectNames={{ prj_1: 'Web Platform' }}
        latestByUnitId={{ unit_1: { version: '0.2.0', releaseId: 'rel_2' } }}
        pendingByUnitId={{ unit_1: 3 }}
        freeze={{ until: '2026-12-01', reason: 'Maintenance window' }}
        preloadedDetailsById={{
          rel_1: { ...BASE_RELEASE, id: 'rel_1', version: '0.1.0' },
          rel_2: { ...BASE_RELEASE, id: 'rel_2', version: '0.2.0' },
        }}
      />
    )

    expect(
      screen.getByText('Deploys frozen until 2026-12-01: Maintenance window')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('region', { name: 'Deployments summary' })
    ).toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="hatch-columns"]')
    ).toBeInTheDocument()

    const currentCard = screen.getByLabelText("What's deployed")
    expect(within(currentCard).getByText('Web Platform')).toBeInTheDocument()
    expect(within(currentCard).getByText('0.1.0')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Compare' }))
    await waitFor(() => {
      expect(screen.getByText('@876/web: 0.1.0 → 0.2.0')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Shipped' }))
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('Edition'), {
      target: { value: 'community' },
    })
    expect(
      screen.getByText('Nothing reached production in this period.')
    ).toBeInTheDocument()
  })
})
