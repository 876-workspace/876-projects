import { describe, expect, it } from 'vitest'
import {
  docsPublicationListSchema,
  requiredPublicationKinds,
} from './docs-publications'

describe('requiredPublicationKinds', () => {
  const counts = { 'api-endpoint': 2, 'sdk-method': 0, error: 5 }

  it('requires nothing when enforcement is advisory', () => {
    expect(
      requiredPublicationKinds(
        { enforcement: 'advisory', scope: 'all' },
        counts
      )
    ).toEqual([])
  })

  it('requires a reference publication for each contract kind present', () => {
    expect(
      requiredPublicationKinds(
        { enforcement: 'strict', scope: 'contracts' },
        counts
      ).map((row) => row.kind)
    ).toEqual(['api-reference', 'error-reference'])
  })

  it('puts the overview first when the scope covers all documentation', () => {
    expect(
      requiredPublicationKinds({ enforcement: 'required', scope: 'all' }, {})
    ).toEqual([
      {
        kind: 'overview',
        reason: 'The documentation policy covers all documentation.',
      },
    ])
  })
})

describe('docsPublicationListSchema', () => {
  it('defaults missing to an empty list', () => {
    expect(
      docsPublicationListSchema.parse({ object: 'list', data: [] }).missing
    ).toEqual([])
  })
})
