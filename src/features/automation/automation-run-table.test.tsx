// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AutomationRunTable } from './automation-run-table.js'
import type { AutomationRun } from './types.js'

function makeRun(overrides?: Partial<AutomationRun>): AutomationRun {
  return {
    object: 'projects.automation-run',
    id: 'run_1',
    ruleId: 'rule_1',
    eventId: 'evt_1',
    status: 'succeeded',
    errorCode: null,
    attempt: 1,
    startedAt: Date.UTC(2026, 2, 4, 9, 30) / 1000,
    finishedAt: Date.UTC(2026, 2, 4, 9, 31) / 1000,
    ...overrides,
  }
}

describe('AutomationRunTable', () => {
  afterEach(cleanup)

  it('renders started and finished times', () => {
    render(<AutomationRunTable runs={[makeRun()]} />)

    expect(screen.getByText('Mar 4, 2026 09:30 UTC')).toBeInTheDocument()
    expect(screen.getByText('Mar 4, 2026 09:31 UTC')).toBeInTheDocument()
  })
})
