import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { statusUpdateSchema } from '../coordination.js'
import {
  initiativeProjectSchema,
  initiativeRollupBatchSchema,
  initiativeRollupSchema,
  initiativeSchema,
} from '../initiatives.js'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createInitiativesResource } from './initiatives.js'

const runtime = buildRuntime({
  baseUrl: 'http://localhost:4030',
  credential: testCredential().credential,
})
const requestMock = vi.mocked(request)
const base = '/v1/organizations/org_1/initiatives'

describe('initiatives resource', () => {
  beforeEach(() => requestMock.mockReset())

  it('maps list filters to the query string', async () => {
    await createInitiativesResource(runtime).list('org_1', {
      status: 'active',
      includeArchived: true,
      startingAfter: 'ini_1',
    })
    expect(requestMock.mock.calls[0]![1]).toMatchObject({
      method: 'GET',
      path: `${base}?status=active&include_archived=true&starting_after=ini_1`,
    })
  })

  it('creates, reparents and reads the rollup', async () => {
    const initiatives = createInitiativesResource(runtime)
    await initiatives.create('org_1', { name: 'Reliability' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ method: 'POST', path: base }),
      initiativeSchema
    )
    await initiatives.reparent('org_1', 'ini_1', null)
    expect(requestMock.mock.calls.at(-1)![1]).toMatchObject({
      path: `${base}/ini_1/parent`,
      body: { parentInitiativeId: null },
    })
    await initiatives.rollup('org_1', 'ini_1')
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ path: `${base}/ini_1/rollup` }),
      initiativeRollupSchema
    )
    await initiatives.rollups('org_1', ['ini_1', 'ini_2'])
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: `${base}/rollups?ids=ini_1%2Cini_2`,
      }),
      initiativeRollupBatchSchema
    )
  })

  it('attaches, reorders and publishes through nested resources', async () => {
    const initiatives = createInitiativesResource(runtime)
    await initiatives.projects.attach('org_1', 'ini_1', { projectId: 'prj_1' })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ path: `${base}/ini_1/projects` }),
      initiativeProjectSchema
    )
    await initiatives.projects.reorder('org_1', 'ini_1', ['prj_2', 'prj_1'])
    expect(requestMock.mock.calls.at(-1)![1]).toMatchObject({
      method: 'PUT',
      path: `${base}/ini_1/projects/order`,
    })
    await initiatives.updates.publish('org_1', 'ini_1', 'stu_1')
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: `${base}/ini_1/updates/stu_1/publish`,
      }),
      statusUpdateSchema
    )
  })
})

describe('activity and update comments', () => {
  beforeEach(() => requestMock.mockReset())

  it('maps activity paging and comment routes', async () => {
    const initiatives = createInitiativesResource(runtime)
    await initiatives.activity('org_1', 'ini_1', {
      limit: 10,
      startingAfter: 'evt_1',
    })
    expect(requestMock.mock.calls[0]![1]).toMatchObject({
      method: 'GET',
      path: `${base}/ini_1/activity?limit=10&starting_after=evt_1`,
    })
    await initiatives.updates.listComments('org_1', 'ini_1', 'upd_1')
    expect(requestMock.mock.calls[1]![1]).toMatchObject({
      method: 'GET',
      path: `${base}/ini_1/updates/upd_1/comments`,
    })
    await initiatives.updates.createComment('org_1', 'ini_1', 'upd_1', {
      body: 'Looks right',
    })
    expect(requestMock.mock.calls[2]![1]).toMatchObject({
      method: 'POST',
      path: `${base}/ini_1/updates/upd_1/comments`,
      body: { body: 'Looks right' },
    })
  })
})

describe('rollup contract', () => {
  it('accepts a null percentage and rejects an out-of-range one', () => {
    const rollup = {
      object: 'projects.initiative-rollup',
      schemaVersion: 1,
      initiativeId: 'ini_1',
      generatedAt: 1,
      initiativeCount: 1,
      percentage: null,
      measurableProjects: 0,
      completedProjects: 0,
      canceledProjects: 0,
      unknownProgressProjects: 0,
      totalProjects: 0,
      activeProjectsHealth: { onTrack: 0, atRisk: 0, offTrack: 0, noUpdate: 0 },
      completionRatePerWeek: [],
    }
    expect(initiativeRollupSchema.safeParse(rollup).success).toBe(true)
    expect(
      initiativeRollupSchema.safeParse({ ...rollup, percentage: 101 }).success
    ).toBe(false)
  })
})
