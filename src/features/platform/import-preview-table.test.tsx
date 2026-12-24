// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ImportPreviewTable } from './import-preview-table.js'
import type { ImportRowPreview } from './types.js'

function makeRow(overrides?: Partial<ImportRowPreview>): ImportRowPreview {
  return {
    rowNumber: 1,
    title: 'Migrate homepage',
    status: 'valid',
    errors: [],
    ...overrides,
  }
}

describe('ImportPreviewTable', () => {
  afterEach(cleanup)

  it('sorts invalid rows before valid rows', () => {
    render(
      <ImportPreviewTable
        rows={[
          makeRow({ rowNumber: 7, status: 'valid' }),
          makeRow({
            rowNumber: 3,
            title: null,
            status: 'invalid',
            errors: ['Missing title'],
          }),
        ]}
      />
    )
    const cells = within(screen.getByRole('table')).getAllByRole('cell')
    const firstRowNumber = cells[0]?.textContent
    expect(firstRowNumber).toBe('3')
  })
})
