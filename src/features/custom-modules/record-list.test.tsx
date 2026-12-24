// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { formatRecordValue, RecordList } from './record-list.js'
import type { CustomModuleRecord } from './types.js'

function makeRecord(
  overrides?: Partial<CustomModuleRecord>
): CustomModuleRecord {
  return {
    object: 'projects.custom-module-record',
    id: 'rec_1',
    moduleId: 'mod_1',
    projectId: 'proj_1',
    title: 'Fix login',
    statusKey: 'doing',
    values: { severity: 'high', estimate: 3 },
    createdAt: Date.UTC(2026, 2, 3) / 1000,
    updatedAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('RecordList', () => {
  afterEach(cleanup)

  it('encodes the record id in the href', () => {
    render(
      <RecordList
        records={[makeRecord({ id: 'rec/one two' })]}
        hrefBase="/records"
      />
    )

    expect(
      within(screen.getByRole('table')).getByRole('link', {
        name: 'Fix login',
      })
    ).toHaveAttribute('href', '/records/rec%2Fone%20two')
  })

  it('caps visible columns at four', () => {
    const columns = [
      { fieldKey: 'a', label: 'A' },
      { fieldKey: 'b', label: 'B' },
      { fieldKey: 'c', label: 'C' },
      { fieldKey: 'd', label: 'D' },
      { fieldKey: 'e', label: 'E' },
    ]
    render(
      <RecordList
        records={[makeRecord()]}
        columns={columns}
        hrefBase="/records"
      />
    )

    const headers = within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .map((header) => header.textContent)

    expect(headers).toEqual(['Title', 'Status', 'A', 'B', 'C', 'D', 'Updated'])
  })

  it('formats each value kind', () => {
    expect(formatRecordValue(null)).toBe('—')
    expect(formatRecordValue(undefined)).toBe('—')
    expect(formatRecordValue('')).toBe('—')
    expect(formatRecordValue('hi')).toBe('hi')
    expect(formatRecordValue(42)).toBe('42')
    expect(formatRecordValue(true)).toBe('Yes')
    expect(formatRecordValue(false)).toBe('No')
    expect(formatRecordValue(['a', 'b'])).toBe('a, b')
    expect(formatRecordValue([])).toBe('—')
  })
})
