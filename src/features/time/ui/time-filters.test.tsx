import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { TimeFilters, type TimeFilterValues } from './time-filters.js'

const FILTERS: TimeFilterValues = {
  status: 'all',
  period: 'this-week',
  from: '',
  to: '',
  contextValue: null,
  workerId: null,
}

describe('TimeFilters', () => {

  it('reveals a custom range for the custom period', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <TimeFilters filters={FILTERS} contextOptions={[]} onChange={onChange} />
    )

    expect(screen.queryByLabelText('From date')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Period'), 'custom')

    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, period: 'custom' })
  })

  it('emits custom range edits', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <TimeFilters
        filters={{ ...FILTERS, period: 'custom' }}
        contextOptions={[]}
        onChange={onChange}
      />
    )

    await user.type(screen.getByLabelText('From date'), '2026-09-01')

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2026-09-01' })
    )
  })
})
