// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { RecordStatusBadge } from './record-status-badge.js'
import type { CustomModuleStatus } from './types.js'

const STATUSES: CustomModuleStatus[] = [
  { key: 'backlog', label: 'Backlog', category: 'open', position: 0 },
  { key: 'doing', label: 'Doing', category: 'in-progress', position: 1 },
  { key: 'shipped', label: 'Shipped', category: 'done', position: 2 },
]

describe('RecordStatusBadge', () => {
  afterEach(cleanup)

  it('resolves the label from the status list', () => {
    render(<RecordStatusBadge statusKey="doing" statuses={STATUSES} />)

    expect(screen.getByText('Doing')).toBeInTheDocument()
  })

  it('falls back to the raw key for an unknown status', () => {
    render(<RecordStatusBadge statusKey="mystery" statuses={STATUSES} />)

    expect(screen.getByText('mystery')).toBeInTheDocument()
  })

  it('prefers an explicit label over the lookup', () => {
    render(
      <RecordStatusBadge
        statusKey="doing"
        statuses={STATUSES}
        label="Custom"
      />
    )

    expect(screen.getByText('Custom')).toBeInTheDocument()
  })
})
