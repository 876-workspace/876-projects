import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

const mocks = vi.hoisted(() => ({
  permission: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.permission,
}))

const { createWorkStructureResource, updateWorkStructureResource } =
  await import('./work-structure.js')

const schema = z.object({ name: z.string().min(1) })

function postRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/x', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

function putRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/x', {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.permission.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
})

describe('createWorkStructureResource', () => {
  it('requires the settings edit permission', async () => {
    await createWorkStructureResource(
      postRequest({ name: 'Bug' }),
      schema,
      async () => ({ data: { id: 'wt_1' }, error: null }),
      'Enter a valid type.'
    )
    expect(mocks.permission).toHaveBeenCalledWith('settings.edit')
  })

  it('returns the permission denial without creating', async () => {
    const denial = Response.json({ error: 'Forbidden.' }, { status: 403 })
    mocks.permission.mockResolvedValue({ response: denial })
    const create = vi.fn()

    const response = await createWorkStructureResource(
      postRequest({ name: 'Bug' }),
      schema,
      create,
      'Enter a valid type.'
    )

    expect(response.status).toBe(403)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects invalid bodies with 422', async () => {
    const create = vi.fn()

    const response = await createWorkStructureResource(
      postRequest({ name: '' }),
      schema,
      create,
      'Enter a valid type.'
    )

    expect(response.status).toBe(422)
    expect(create).not.toHaveBeenCalled()
  })

  it('maps service errors to 400', async () => {
    const response = await createWorkStructureResource(
      postRequest({ name: 'Bug' }),
      schema,
      async () => ({ data: null, error: { message: 'Taken.' } }),
      'Enter a valid type.'
    )

    expect(response.status).toBe(400)
  })

  it('creates with 201', async () => {
    const create = vi.fn(async () => ({
      data: { id: 'wt_1' },
      error: null,
    }))

    const response = await createWorkStructureResource(
      postRequest({ name: 'Bug' }),
      schema,
      create,
      'Enter a valid type.'
    )

    expect(response.status).toBe(201)
    expect(create).toHaveBeenCalledWith('org_1', { name: 'Bug' })
  })
})

describe('updateWorkStructureResource', () => {
  const context = { params: Promise.resolve({ id: 'wt_1' }) }

  it('requires the settings edit permission', async () => {
    await updateWorkStructureResource(
      putRequest({ name: 'Bug' }),
      context,
      schema,
      async () => ({ data: { id: 'wt_1' }, error: null }),
      'Enter a valid type.'
    )
    expect(mocks.permission).toHaveBeenCalledWith('settings.edit')
  })

  it('rejects invalid bodies with 422', async () => {
    const update = vi.fn()

    const response = await updateWorkStructureResource(
      putRequest({ name: '' }),
      context,
      schema,
      update,
      'Enter a valid type.'
    )

    expect(response.status).toBe(422)
    expect(update).not.toHaveBeenCalled()
  })

  it('updates with 200', async () => {
    const update = vi.fn(async () => ({
      data: { id: 'wt_1' },
      error: null,
    }))

    const response = await updateWorkStructureResource(
      putRequest({ name: 'Bug' }),
      context,
      schema,
      update,
      'Enter a valid type.'
    )

    expect(response.status).toBe(200)
    expect(update).toHaveBeenCalledWith('org_1', 'wt_1', { name: 'Bug' })
  })
})
