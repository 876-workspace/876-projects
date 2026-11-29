import { describe, expect, it, vi } from 'vitest'

const entry = (enforcement: 'mandatory' | 'recommended' | 'optional') =>
  ({
    artifact: { slug: 'fixture/card', kind: 'guide', status: 'published' },
    revision: { id: 'rev_1', enforcement },
  }) as never

vi.mock('./manifest.js', () => ({
  apiExtensions: {
    apiRouters: [],
    publicRouters: [],
    jobs: [],
    guidanceSources: [
      {
        id: 'fixture-source',
        entries: async () => [entry('mandatory'), entry('optional')],
      },
    ],
    preferenceDefinitions: [],
  },
}))

describe('sourced guidance', () => {
  it('labels entries with their source and never allows mandatory', async () => {
    const { sourcedGuidance } = await import('./guidance-sources.js')
    const entries = await sourcedGuidance({
      organizationId: 'org_1',
      channel: 'stable',
    })
    const fixtureEntries = entries.filter((e) => e.source === 'fixture-source')
    expect(fixtureEntries.map((e) => e.source)).toEqual([
      'fixture-source',
      'fixture-source',
    ])
    expect(fixtureEntries.map((e) => e.revision.enforcement)).toEqual([
      'recommended',
      'optional',
    ])
    const customersEntries = entries.filter(
      (e) => e.source === 'customers-guidance'
    )
    expect(customersEntries.map((e) => e.artifact.slug).sort()).toEqual([
      'customers-change-order-estimator',
      'customers-client-request-triage',
    ])
    expect(
      entries.every((e) => e.revision.enforcement !== 'mandatory')
    ).toBe(true)
  })
})
