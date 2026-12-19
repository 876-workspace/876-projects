import { describe, expect, it } from 'vitest'

import {
  DOCS_COVERAGE_VIEWS,
  contractCoverageState,
  emptyCoverageCounts,
  type ContractCoverageInput,
} from './docs-contract-coverage'

const page = (
  overrides: Partial<NonNullable<ContractCoverageInput['page']>> = {}
) => ({
  archived: false,
  published: true,
  possiblyStale: false,
  thin: false,
  ...overrides,
})

describe('contractCoverageState', () => {
  const base: ContractCoverageInput = {
    kind: 'sdk-method',
    exclusion: null,
    page: null,
    annotation: null,
  }

  it.each([
    [{ ...base }, 'missing'],
    [{ ...base, exclusion: 'Internal helper.' }, 'excluded'],
    [{ ...base, page: page() }, 'current'],
    [{ ...base, page: page({ possiblyStale: true }) }, 'outdated'],
    [{ ...base, page: page({ published: false }) }, 'unverified'],
    [{ ...base, page: page({ thin: true }) }, 'partial'],
    [{ ...base, page: page({ archived: true }) }, 'missing'],
  ] as const)('reads %o as %s', (input, state) =>
    expect(contractCoverageState(input)).toBe(state)
  )

  it('lets an error code’s annotation cover it when there is no page', () => {
    const error = { ...base, kind: 'error' as const }
    expect(
      contractCoverageState({
        ...error,
        annotation: { published: true, draft: false, fields: 3 },
      })
    ).toBe('current')
    expect(
      contractCoverageState({
        ...error,
        annotation: { published: true, draft: false, fields: 1 },
      })
    ).toBe('partial')
    expect(
      contractCoverageState({
        ...error,
        annotation: { published: false, draft: true, fields: 0 },
      })
    ).toBe('unverified')
    // Only error codes read annotations.
    expect(
      contractCoverageState({
        ...base,
        annotation: { published: true, draft: false, fields: 3 },
      })
    ).toBe('missing')
  })

  it('has the five saved views and zeroed counts', () => {
    expect(DOCS_COVERAGE_VIEWS.map((view) => view.label)).toEqual([
      'Undocumented endpoints',
      'Undocumented SDK methods',
      'Outdated pages',
      'Missing error references',
      'Awaiting publication',
    ])
    expect(Object.values(emptyCoverageCounts())).toEqual([0, 0, 0, 0, 0, 0])
  })
})
