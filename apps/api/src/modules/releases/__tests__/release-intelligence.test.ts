import { describe, expect, it } from 'vitest'

import { diffBillOfMaterials } from '../release-compare.js'
import { changelogLines } from '../release-adoption.js'
import { freezeFromValue } from '../release-freeze.js'
import { orderProducerFirst, walkConsumers } from '../release-impact.js'
import {
  READINESS_LABELS,
  summarizeReadiness,
  unapprovedNoteViews,
} from '../release-readiness.js'
import { approvedHighlight, shippedStateOf } from '../release-shipped.js'

describe('readiness', () => {
  const findings = [
    { check: 'changes' as const, problem: true, detail: '2 entries' },
    { check: 'docs' as const, problem: false, detail: '' },
  ]

  it('is advisory unless the organization lists the check', () => {
    expect(summarizeReadiness(findings, []).state).toBe('advisories')
    const blocked = summarizeReadiness(findings, ['changes'])
    expect(blocked.state).toBe('blocked')
    expect(blocked.items[0]).toMatchObject({
      label: READINESS_LABELS.changes,
      state: 'blocked',
    })
    expect(summarizeReadiness([findings[1]!], ['docs']).state).toBe('ready')
  })

  it('finds note views awaiting approval for each approval setting', () => {
    const notes = {
      internal: { state: 'draft' },
      public: { state: 'approved' },
      store: { en: { state: 'draft' } },
    }
    expect(unapprovedNoteViews(notes, 'none')).toEqual([])
    expect(unapprovedNoteViews(notes, 'public')).toEqual(['store:en'])
    expect(unapprovedNoteViews(notes, 'all')).toEqual(['internal', 'store:en'])
    expect(unapprovedNoteViews(null, 'all')).toEqual([])
  })
})

describe('impact ordering', () => {
  it('walks once per entity through a cycle', async () => {
    const edges = [
      { from: 'b', to: 'a' },
      { from: 'c', to: 'b' },
      { from: 'a', to: 'c' },
    ]
    const walked = await walkConsumers('a', async (toIds) =>
      edges.filter((edge) => toIds.includes(edge.to))
    )
    expect([...walked.depths]).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 2],
    ])
  })

  it('orders producers before consumers and tolerates cycles', () => {
    const nodes = [
      { id: 'x', depth: 1, name: 'x' },
      { id: 'y', depth: 1, name: 'y' },
      { id: 'p', depth: 0, name: 'p' },
    ]
    // x consumes y; both consume p.
    const edges = [
      { from: 'x', to: 'y' },
      { from: 'x', to: 'p' },
      { from: 'y', to: 'p' },
    ]
    expect(orderProducerFirst(nodes, edges)).toEqual(['p', 'y', 'x'])
    expect(
      orderProducerFirst(nodes, [...edges, { from: 'p', to: 'x' }])
    ).toHaveLength(3)
  })
})

describe('compare and adoption helpers', () => {
  it('diffs bills of materials', () => {
    expect(
      diffBillOfMaterials(
        [{ package: 'a', version: '1' }],
        [
          { package: 'a', version: '2' },
          { package: 'b', version: '1' },
        ]
      )
    ).toEqual([
      { package: 'a', change: 'version-changed', from: '1', to: '2' },
      { package: 'b', change: 'added', from: null, to: '1' },
    ])
    expect(diffBillOfMaterials(null, undefined)).toEqual([])
  })

  it('lists changelog lines after the running version', () => {
    const released = [
      {
        id: '1',
        version: '0.1.0',
        artifact: null,
        billOfMaterials: null,
        changeEntries: [
          {
            id: 'a',
            category: 'added',
            summary: 'One',
            breaking: false,
            migration: null,
            userVisible: true,
          },
        ],
      },
      {
        id: '2',
        version: '0.2.0',
        artifact: null,
        billOfMaterials: null,
        changeEntries: [
          {
            id: 'b',
            category: 'added',
            summary: 'Two',
            breaking: false,
            migration: null,
            userVisible: true,
          },
          {
            id: 'c',
            category: 'fixed',
            summary: 'Hidden',
            breaking: false,
            migration: null,
            userVisible: false,
          },
        ],
      },
    ]
    expect(changelogLines(released, '0.1.0', '0.2.0')).toEqual(['- 0.2.0: Two'])
    expect(changelogLines(released, null, '0.2.0')).toEqual([
      '- 0.1.0: One',
      '- 0.2.0: Two',
    ])
  })
})

describe('shipped state, freeze and highlights', () => {
  const release = (status: string, deployments: Array<[string, number]>) => ({
    version: '0.2.0',
    status,
    releaseUnit: { tagPrefix: 'web' },
    deployments: deployments.map(([environment, at]) => ({
      environment,
      startedAt: BigInt(at),
      finishedAt: null,
    })),
  })

  it('derives waiting, staging and shipped', () => {
    expect(shippedStateOf([])).toEqual({ state: 'waiting' })
    expect(shippedStateOf([null])).toEqual({ state: 'waiting' })
    expect(shippedStateOf([release('draft', [['staging', 5]])])).toEqual({
      state: 'waiting',
    })
    expect(shippedStateOf([release('candidate', [['staging', 5]])])).toEqual({
      state: 'staging',
    })
    expect(
      shippedStateOf([
        release('released', [['production', 20]]),
        release('released', [['production', 10]]),
      ])
    ).toEqual({ state: 'shipped', unit: 'web', version: '0.2.0', at: 10 })
  })

  it('treats a freeze as active until its end', () => {
    expect(freezeFromValue({ mode: 'off' }, 'organization', 10)).toBeNull()
    expect(
      freezeFromValue({ mode: 'block', until: 5 }, 'organization', 10)
    ).toBeNull()
    expect(
      freezeFromValue({ mode: 'block', until: 50, reason: 'r' }, 'project', 10)
    ).toEqual({ mode: 'block', until: 50, reason: 'r', scope: 'project' })
    expect(freezeFromValue({ mode: 'nonsense' }, 'organization', 10)).toBeNull()
  })

  it('shows only an approved public headline', () => {
    expect(
      approvedHighlight({ public: { state: 'draft', headline: 'x' } })
    ).toBeNull()
    expect(
      approvedHighlight({ public: { state: 'approved', headline: 'x' } })
    ).toBe('x')
    expect(approvedHighlight(null)).toBeNull()
  })
})
