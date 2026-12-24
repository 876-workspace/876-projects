import { beforeEach, describe, expect, it, vi } from 'vitest'

import { testCredential } from '../test-credential.js'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  customModuleSchema,
  customRecordListSchema,
  deletedSchema,
} from '../types.js'
import { createCustomModulesResource } from './custom-modules.js'

describe('custom modules resource', () => {
  const resource = createCustomModulesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('retrieves, updates, and deletes a module', async () => {
    await resource.retrieveModule('org 1', 'cmod/1')
    await resource.updateModule('org 1', 'cmod/1', { singularName: 'Hazard' })
    await resource.deleteModule('org 1', 'cmod/1')
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/custom-modules/cmod%2F1',
        signal: undefined,
      },
      customModuleSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org%201/custom-modules/cmod%2F1',
        body: { singularName: 'Hazard' },
        signal: undefined,
      },
      customModuleSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/custom-modules/cmod%2F1',
        signal: undefined,
      },
      deletedSchema
    )
  })

  it('lists records with filters encoded', async () => {
    await resource.listRecords('org 1', 'cmod_1', {
      limit: 10,
      status: 'triage',
      q: 'risk',
      fieldKey: 'severity',
      fieldValue: 'high',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/custom-modules/cmod_1/records?limit=10&status=triage&q=risk&fieldKey=severity&fieldValue=high',
        signal: undefined,
      },
      customRecordListSchema
    )
  })

  it('encodes the order and one cursor before reading a sorted page', async () => {
    await resource.listRecords('org 1', 'cmod_1', {
      sort: 'title',
      endingBefore: 'record 2',
      projectId: 'prj_1',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/custom-modules/cmod_1/records?sort=title&endingBefore=record+2&projectId=prj_1',
      }),
      customRecordListSchema
    )
  })

  it('fetches a module report as CSV text through fetch', async () => {
    const fetchMock = vi.fn(
      async () => new Response('status,label,count\r\n', { status: 200 })
    )
    const csvResource = createCustomModulesResource(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch: fetchMock,
      })
    )
    const result = await csvResource.statusReport('org 1', 'cmod_1', {
      format: 'csv',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        '/custom-modules/cmod_1/reports/by-status?format=csv'
      ),
      expect.objectContaining({ method: 'GET' })
    )
    expect(result).toEqual({
      data: 'status,label,count\r\n',
      error: null,
    })
    expect(requestMock).not.toHaveBeenCalled()
  })
})
