import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  changeEntryListSchema,
  changeEntrySchema,
  currentDeploymentsSchema,
  deletedSchema,
  deploymentSchema,
  releaseDetailSchema,
  releaseListSchema,
  releaseSchema,
  releaseUnitListSchema,
  releaseUnitSchema,
  releaseUnitStatusSchema,
  rollbackResultSchema,
  whatsNewResponseSchema,
} from '../types.js'
import {
  createChangeEntriesResource,
  createDeploymentsResource,
  createReleasesResource,
  createReleaseUnitsResource,
} from './releases.js'

const runtime = buildRuntime({
  baseUrl: 'http://localhost:4030',
  credential: testCredential().credential,
})
const base = '/v1/organizations/org_1/projects/prj_1'
const requestMock = vi.mocked(request)

describe('releases resource', () => {
  const resource = createReleasesResource(runtime)
  beforeEach(() => requestMock.mockReset())

  it('calls release endpoints correctly', async () => {
    await resource.list('org_1', 'prj_1', { status: 'draft', unit: 'sdk' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      { method: 'GET', path: `${base}/releases?status=draft&unit=sdk`, signal: undefined },
      releaseListSchema
    )

    await resource.prepare('org_1', 'prj_1', 'sdk', { pre: 'beta' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/release-units/sdk/releases/prepare`,
        body: { pre: 'beta' },
        signal: undefined,
      },
      releaseSchema
    )

    await resource.retrieve('org_1', 'prj_1', 'rel_1')
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      { method: 'GET', path: `${base}/releases/rel_1`, signal: undefined },
      releaseDetailSchema
    )

    await resource.update('org_1', 'prj_1', 'rel_1', {
      expectedRevision: 2,
      status: 'released',
      commitSha: 'abcdef1',
      tag: 'sdk-v0.1.0',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: `${base}/releases/rel_1`,
        body: {
          expectedRevision: 2,
          status: 'released',
          commitSha: 'abcdef1',
          tag: 'sdk-v0.1.0',
        },
        signal: undefined,
      },
      releaseSchema
    )

    await resource.remove('org_1', 'prj_1', 'rel_1', 3)
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: `${base}/releases/rel_1`,
        body: { expectedRevision: 3 },
        signal: undefined,
      },
      deletedSchema
    )

    await resource.whatsNew('org_1', 'prj_1', 'sdk', { limit: 5 })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/release-units/sdk/whats-new?limit=5`,
        signal: undefined,
      },
      whatsNewResponseSchema
    )
  })
})

describe('release units resource', () => {
  const resource = createReleaseUnitsResource(runtime)
  beforeEach(() => requestMock.mockReset())

  it('calls unit endpoints correctly', async () => {
    await resource.list('org_1', 'prj_1')
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      { method: 'GET', path: `${base}/release-units`, signal: undefined },
      releaseUnitListSchema
    )
    await resource.create('org_1', 'prj_1', { tagPrefix: 'sdk' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/release-units`,
        body: { tagPrefix: 'sdk' },
        signal: undefined,
      },
      releaseUnitSchema
    )
    await resource.update('org_1', 'prj_1', 'rlu_1', { sourcePath: 'sdk' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: `${base}/release-units/rlu_1`,
        body: { sourcePath: 'sdk' },
        signal: undefined,
      },
      releaseUnitSchema
    )
    await resource.status('org_1', 'prj_1', 'rlu_1')
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      { method: 'GET', path: `${base}/release-units/rlu_1/status`, signal: undefined },
      releaseUnitStatusSchema
    )
    await resource.rollback('org_1', 'prj_1', 'rlu_1', {
      environment: 'production',
      reason: 'regression',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/release-units/rlu_1/rollback`,
        body: { environment: 'production', reason: 'regression' },
        signal: undefined,
      },
      rollbackResultSchema
    )
  })
})

describe('change entries resource', () => {
  const resource = createChangeEntriesResource(runtime)
  beforeEach(() => requestMock.mockReset())

  it('creates and lists entries', async () => {
    await resource.create('org_1', 'prj_1', 'sdk', {
      summary: 'Added a thing',
      category: 'added',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/release-units/sdk/change-entries`,
        body: { summary: 'Added a thing', category: 'added' },
        signal: undefined,
      },
      changeEntrySchema
    )
    await resource.list('org_1', 'prj_1', 'sdk', { unreleased: true })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/release-units/sdk/change-entries?unreleased=true`,
        signal: undefined,
      },
      changeEntryListSchema
    )
  })
})

describe('deployments resource', () => {
  const resource = createDeploymentsResource(runtime)
  beforeEach(() => requestMock.mockReset())

  it('records, updates and lists current deployments', async () => {
    await resource.record('org_1', 'prj_1', 'rel_1', {
      environment: 'staging',
      provider: 'netlify',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/releases/rel_1/deployments`,
        body: { environment: 'staging', provider: 'netlify' },
        signal: undefined,
      },
      deploymentSchema
    )
    await resource.update('org_1', 'prj_1', 'dep_1', { status: 'succeeded' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: `${base}/deployments/dep_1`,
        body: { status: 'succeeded' },
        signal: undefined,
      },
      deploymentSchema
    )
    await resource.current('org_1', { environment: 'production' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/deployments/current?environment=production',
        signal: undefined,
      },
      currentDeploymentsSchema
    )
  })
})
