import type { SavedView } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    savedViews: {
      list: mocks.list,
      create: mocks.create,
      update: mocks.update,
      delete: mocks.remove,
    },
  },
}))

const { readReportViews } = await import('./model')
const { setReportPin } = await import('./pins')

const spec = {
  key: 'issue-details',
  scope: { type: 'organization' },
  period: { key: 'last-30-days' },
}

function row(id: string, extra: Partial<SavedView> = {}): SavedView {
  return {
    object: 'projects.saved-view',
    id,
    tenantId: 'ten_1',
    subjectType: 'report',
    scopeType: 'tenant',
    scopeId: null,
    name: id,
    description: null,
    filters: spec,
    display: { view: 'table', pinned: false },
    position: 0,
    visibility: 'personal',
    ownerUserId: 'usr_1',
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}

const pinRow = (
  id: string,
  pinOf: { type: 'report' } | { type: 'saved'; id: string },
  key = 'issue-details'
) =>
  row(id, {
    filters: { key },
    display: { view: 'table', pinned: true, pinOf },
  })

const actor = { actorUserId: 'usr_1', actorPermissions: ['issues.view'] }
const listed = (rows: SavedView[]) =>
  mocks.list.mockResolvedValue({ data: { data: rows }, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.create.mockResolvedValue({ data: {}, error: null })
  mocks.update.mockResolvedValue({ data: {}, error: null })
  mocks.remove.mockResolvedValue({ data: {}, error: null })
})

describe('pinned and saved reports', () => {
  it('orders the viewer’s pins as the service lists the rows', () => {
    const views = readReportViews(
      [
        row('mine', { display: { view: 'table', pinned: true } }),
        row('theirs', {
          ownerUserId: 'usr_2',
          visibility: 'shared',
          // Their pin is not the viewer's.
          display: { view: 'table', pinned: true },
        }),
        pinRow('pin_report', { type: 'report' }, 'issue-summary'),
        pinRow('pin_theirs', { type: 'saved', id: 'theirs' }),
        pinRow('pin_gone', { type: 'saved', id: 'deleted' }),
      ],
      'usr_1'
    )

    expect(
      views.pinned.map((pin) =>
        pin.type === 'report' ? pin.key : pin.report.id
      )
    ).toEqual(['mine', 'issue-summary', 'theirs'])
    // Pin rows are not saved reports.
    expect(views.saved.map((entry) => entry.id)).toEqual(['mine', 'theirs'])
  })

  it('links a saved report with its whole query in the URL', () => {
    const [entry] = readReportViews([row('mine')], 'usr_1').saved

    expect(entry?.href).toBe(
      '/reports/issue-details?period=last-30-days&saved=mine'
    )
  })

  it('flags the viewer’s own saved report when pinning it', async () => {
    listed([row('mine')])

    await setReportPin('org_1', actor, {
      type: 'saved',
      id: 'mine',
      pinned: true,
    })

    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'mine',
      { display: { view: 'table', pinned: true } },
      actor
    )
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('records a personal pin for someone else’s report', async () => {
    listed([row('theirs', { ownerUserId: 'usr_2', visibility: 'shared' })])

    await setReportPin('org_1', actor, {
      type: 'saved',
      id: 'theirs',
      pinned: true,
    })

    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        subjectType: 'report',
        filters: { key: 'issue-details' },
        display: {
          view: 'table',
          pinned: true,
          pinOf: { type: 'saved', id: 'theirs' },
        },
      }),
      actor
    )
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('unpins a built-in report by removing its pin row', async () => {
    listed([pinRow('pin_1', { type: 'report' })])

    await setReportPin('org_1', actor, {
      type: 'report',
      key: 'issue-details',
      pinned: false,
    })

    expect(mocks.remove).toHaveBeenCalledWith('org_1', 'pin_1', actor)
  })
})
