import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import { ExecutionRuntimeSnapshot } from './execution-runtime-snapshot.js'

describe('ExecutionRuntimeSnapshot', () => {
  it('renders boolean false and integer zero without losing their values', () => {
    render(
      <ExecutionRuntimeSnapshot
        configuration={{
          model: { modelKey: null, rawIdentifier: 'private/model' },
          harness: { harnessKey: 'custom', version: null },
          route: { routeKey: null },
          options: [
            {
              semanticKey: 'reasoning.enabled',
              effectiveValue: false,
              source: 'unreported',
              reportedBy: 'harness',
            },
            {
              semanticKey: 'reasoning.token-budget',
              effectiveValue: 0,
              source: 'explicit',
              reportedBy: 'adapter',
            },
          ],
        }}
      />
    )
    expect(screen.getByText('false')).toBeDefined()
    expect(screen.getByText('0')).toBeDefined()
  })
})
