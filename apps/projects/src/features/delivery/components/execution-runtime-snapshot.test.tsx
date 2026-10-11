import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import { ExecutionRuntimeSnapshot } from './execution-runtime-snapshot'

describe('ExecutionRuntimeSnapshot', () => {
  it('distinguishes unsupported, unreported, and explicit states', () => {
    render(
      <ExecutionRuntimeSnapshot
        configuration={{
          model: { modelKey: 'muse-spark-1.3', rawIdentifier: 'muse' },
          harness: { harnessKey: 'muse-code', version: null },
          route: { routeKey: 'native', rawProfile: null },
          options: [
            {
              semanticKey: 'reasoning.effort',
              source: 'unsupported',
              reportedBy: 'adapter',
            },
            {
              semanticKey: 'runtime.variant',
              source: 'unreported',
              reportedBy: 'harness',
            },
            {
              semanticKey: 'service-tier',
              rawKey: 'service_tier',
              requestedValue: 'priority',
              effectiveValue: 'priority',
              source: 'explicit',
              reportedBy: 'harness',
            },
          ],
        }}
      />
    )
    expect(
      screen.getByText('Not supported by this runtime/model')
    ).toBeDefined()
    expect(screen.getByText('Unsupported')).toBeDefined()
    expect(screen.getAllByText('Not reported').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('priority')).toBeDefined()
    expect(screen.getByText('Explicit')).toBeDefined()
  })

  it('renders the controller separately from the execution harness', () => {
    render(
      <ExecutionRuntimeSnapshot
        configuration={{
          model: { modelKey: 'gpt-6.1-sol', rawIdentifier: null },
          harness: {
            harnessKey: 'codex-cli',
            version: '0.30.0',
            controllerHarnessKey: 't3-code',
          },
          route: { routeKey: 'native', rawProfile: null },
          options: [],
        }}
      />
    )
    expect(screen.getByText('Controller')).toBeDefined()
    expect(screen.getByText('t3-code')).toBeDefined()
  })
})
