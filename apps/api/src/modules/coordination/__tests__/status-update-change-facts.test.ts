import { describe, expect, it, vi } from 'vitest'
import type { Tx } from '../coordination.repository.js'
import { captureUpdateChanges } from '../status-update-change-facts.js'
import { serializeStatusUpdate } from '../coordination.serializers.js'

const project = { type: 'project' as const, id: 'prj_a', projectId: 'prj_a' }
const initiative = { type: 'initiative' as const, id: 'ini_a', projectId: null }
const scope = (total: number) => ({ schemaVersion: 1, work: { total } })
const previous = {
  id: 'upd_1',
  publishedAt: 200n,
  progress: {
    ...scope(2),
    _changeCursor: { at: 200, ids: ['seen'], truncated: false },
  },
}
const evt = (id: string, createdAt: bigint, from: string, to: string) => ({
  id,
  createdAt,
  metadata: { field: 'targetDate', from, to },
  eventType: 'project.dates_changed',
})

function db(
  rows: Array<object> = [],
  goals: Array<object> = [],
  visible: Array<object> = []
) {
  const mocks = {
    activityEvent: { findMany: vi.fn().mockResolvedValue(rows) },
    goalEvent: { findMany: vi.fn().mockResolvedValue(goals) },
    project: { findMany: vi.fn().mockResolvedValue(visible) },
  }
  return { tx: mocks as unknown as Tx, mocks }
}

describe('immutable status update change facts', () => {
  it('establishes a baseline without making up historical changes at first publication', async () => {
    const { tx, mocks } = db([evt('at-baseline', 200n, '500', '600')])
    const snapshot = await captureUpdateChanges(
      tx,
      'ten_a',
      project,
      null,
      200n,
      scope(2)
    )
    expect(snapshot.changes).toMatchObject({
      baseline: true,
      facts: [],
      previousUpdateId: null,
    })
    expect(snapshot.cursor).toMatchObject({ at: 200, ids: ['at-baseline'] })
    expect(mocks.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_a',
          entityId: 'prj_a',
          createdAt: { equals: 200n },
        }),
      })
    )
  })

  it('honors both publication bounds and keeps reverted dates as separate facts', async () => {
    const { tx, mocks } = db(
      [
        evt('newest', 220n, '700', '600'),
        evt('new-at-lower-bound', 200n, '600', '700'),
        evt('seen', 200n, '500', '600'),
      ],
      [
        {
          id: 'goal-change',
          createdAt: 211n,
          fromValue: 'active',
          toValue: 'completed',
        },
      ]
    )
    const snapshot = await captureUpdateChanges(
      tx,
      'ten_a',
      project,
      previous,
      220n,
      scope(3)
    )
    expect(mocks.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { gte: 200n, lte: 220n } }),
      })
    )
    expect(snapshot.changes).toMatchObject({
      baseline: false,
      incomplete: false,
      previousUpdateId: 'upd_1',
      previousPublishedAt: 200,
      facts: [
        { kind: 'issue-scope', before: '2', after: '3' },
        { kind: 'target-date', before: '700', after: '600' },
        { kind: 'milestone', before: 'active', after: 'completed' },
        { kind: 'target-date', before: '600', after: '700' },
      ],
    })
    expect(snapshot.cursor.ids).toEqual(['newest'])
  })

  it('queries exclusive lower seconds for old publications and identifies incomplete coverage', async () => {
    const { tx, mocks } = db()
    const snapshot = await captureUpdateChanges(
      tx,
      'ten_a',
      project,
      {
        id: 'old',
        publishedAt: 200n,
        progress: scope(2),
      },
      220n,
      scope(2)
    )
    expect(mocks.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { gt: 200n, lte: 220n } }),
      })
    )
    expect(snapshot.changes).toMatchObject({
      baseline: false,
      incomplete: true,
      facts: [],
    })
  })

  it('reports a clean period with no change separately from unavailable history', async () => {
    const { tx } = db()
    expect(
      (
        await captureUpdateChanges(
          tx,
          'ten_a',
          project,
          previous,
          220n,
          scope(2)
        )
      ).changes
    ).toMatchObject({ baseline: false, incomplete: false, facts: [] })
  })

  it('does not expose a private attachment, a child reference, or a lead identifier', async () => {
    const { tx, mocks } = db(
      [
        {
          id: 'secret',
          createdAt: 217n,
          eventType: 'initiative.project_attached',
          metadata: { projectId: 'prj_private' },
        },
        {
          id: 'public',
          createdAt: 216n,
          eventType: 'initiative.project_detached',
          metadata: { projectId: 'prj_public' },
        },
        {
          id: 'owner',
          createdAt: 215n,
          eventType: 'initiative.owner_changed',
          metadata: { to: 'usr_secret' },
        },
      ],
      [],
      [{ id: 'prj_public' }]
    )
    const { changes } = await captureUpdateChanges(
      tx,
      'ten_a',
      initiative,
      previous,
      220n,
      null
    )
    expect(mocks.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_a',
          visibility: 'organization',
        }),
      })
    )
    expect(changes.facts).toEqual([
      {
        kind: 'project-removed',
        at: 216,
        href: '/initiatives/ini_a#activity',
        before: null,
        after: null,
      },
      {
        kind: 'owner',
        at: 215,
        href: '/initiatives/ini_a#activity',
        before: null,
        after: null,
      },
    ])
    expect(JSON.stringify(changes)).not.toMatch(
      /prj_private|prj_public|usr_secret/
    )
  })

  it('caps summaries and leaves internal cursors outside the API’s progress shape', async () => {
    const { tx } = db(
      Array.from({ length: 21 }, (_, i) => evt(`row-${i}`, 221n, '500', '800'))
    )
    const { changes, cursor } = await captureUpdateChanges(
      tx,
      'ten_a',
      project,
      previous,
      221n,
      scope(2)
    )
    expect(changes.facts).toHaveLength(15)
    expect(changes.incomplete).toBe(true)
    const row = serializeStatusUpdate({
      ordinal: 1n,
      id: 'upd_2',
      tenantId: 'ten_a',
      subjectType: 'project',
      subjectId: 'prj_a',
      health: 'on-track',
      body: '',
      contentFormat: 'markdown',
      contentJson: null,
      contentSchemaVersion: null,
      source: 'manual',
      actor: null,
      authorUserId: null,
      authorExecutionId: null,
      progress: { ...scope(2), _changeFacts: changes, _changeCursor: cursor },
      requestKey: null,
      revision: 1,
      publishedAt: 221n,
      publishedByUserId: null,
      editedAt: 222n,
      deletedAt: null,
      createdAt: 221n,
      updatedAt: 222n,
    })
    expect(row.progress).toEqual(scope(2))
    expect(row.changeFacts).toEqual(changes)
    expect(JSON.stringify(row)).not.toContain('_changeCursor')
  })
})
