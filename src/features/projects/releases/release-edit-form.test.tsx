import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Release } from '@876/projects/contracts'

import { ReleaseEditForm } from './release-edit-form.js'

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

const release: Release = {
  object: 'projects.release',
  id: 'rel_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  releaseUnitId: 'unit_1',
  name: 'Existing name',
  description: 'Existing description',
  version: '1.2.3',
  channel: 'stable',
  status: 'draft',
  commitSha: null,
  tag: null,
  buildNumber: 7,
  artifact: null,
  billOfMaterials: null,
  standardsSnapshot: null,
  notes: null,
  approvedByUserId: null,
  approvedAt: null,
  publishedAt: null,
  startDate: 1700000001,
  releaseDate: null,
  releasedAt: null,
  revision: 4,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}
const path = '/projects/prj_1/releases/rel_1'
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ReleaseEditForm', () => {
  it('sends only changed metadata and the observed revision, without changing dates or status', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ data: { ...release, revision: 5 } })
    )
    render(<ReleaseEditForm projectId="prj_1" release={release} />)
    expect(screen.getByLabelText('Version')).toHaveValue('1.2.3')
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New name' },
    })
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save release' }))
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(path))
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/api${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 4,
        name: 'New name',
        description: null,
      }),
    })
  })

  it('converts changed dates to UTC and keeps untouched release fields out of the request', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: release }))
    render(<ReleaseEditForm projectId="prj_1" release={release} />)
    fireEvent.change(screen.getByLabelText('Planned release date'), {
      target: { value: '2027-01-02' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save release' }))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      expectedRevision: 4,
      releaseDate: Date.UTC(2027, 0, 2) / 1000,
    })
  })

  it('does not submit an unchanged release', () => {
    render(<ReleaseEditForm projectId="prj_1" release={release} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save release' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Make a change before saving.'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('retains unsaved edits on a revision conflict and does not silently retry', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          data: null,
          error: {
            code: 'projects/release-revision-conflict',
            message: 'Version changed',
          },
        },
        { status: 409 }
      )
    )
    render(<ReleaseEditForm projectId="prj_1" release={release} />)
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Keep my edit' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save release' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This release changed after you opened it.'
    )
    expect(screen.getByLabelText('Name')).toHaveValue('Keep my edit')
    expect(router.replace).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not delete until confirmed, then returns to the releases list', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { deleted: true } }))
    render(<ReleaseEditForm projectId="prj_1" release={release} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete release' }))
    const confirmation = await screen.findByRole('alertdialog', {
      name: 'Delete 1.2.3?',
    })
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(
      within(confirmation).getByRole('button', { name: 'Delete release' })
    )
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/projects/prj_1/releases')
    )
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/api${path}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 4 }),
    })
  })

  it('keeps the confirmation open and shows the actual API error if deletion fails', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          data: null,
          error: {
            code: 'projects/release-immutable',
            message: 'Released versions cannot be deleted.',
          },
        },
        { status: 409 }
      )
    )
    render(<ReleaseEditForm projectId="prj_1" release={release} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete release' }))
    const confirmation = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(confirmation).getByRole('button', { name: 'Delete release' })
    )
    expect(await within(confirmation).findByRole('alert')).toHaveTextContent(
      'Released versions cannot be deleted.'
    )
    expect(router.replace).not.toHaveBeenCalled()
  })
})
