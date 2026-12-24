// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ImportJobList } from './import-job-list.js'
import type { ImportJob } from './types.js'

function makeJob(overrides?: Partial<ImportJob>): ImportJob {
  return {
    object: 'projects.import-job',
    id: 'imp_1',
    source: 'jira-csv',
    status: 'completed',
    rowCount: 120,
    errorCount: 3,
    importedCount: 117,
    createdAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('ImportJobList', () => {
  afterEach(cleanup)

  it('renders the created day', () => {
    render(<ImportJobList jobs={[makeJob()]} />)
    expect(screen.getByText(/Mar 4, 2026/)).toBeInTheDocument()
  })
})
