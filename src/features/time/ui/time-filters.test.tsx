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
  it('renders with zero data', () => {
    render(
      <TimeFilters filters={FILTERS} contextOptions={[]} onChange={vi.fn()} />
    )

    expect(screen.getByLabelText('Status')).toBeInTheDocument()
    expect(screen.getByLabelText('Period')).toBeInTheDocument()
    expect(screen.getByLabelText('Context')).toBeInTheDocument()
    expect(screen.getByLabelText('Worker')).toBeInTheDocument()
  })

  it('emits status changes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <TimeFilters filters={FILTERS} contextOptions={[]} onChange={onChange} />
    )

    await user.selectOptions(screen.getByLabelText('Status'), 'submitted')

    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, status: 'submitted' })
  })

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

  it('emits context and worker selection', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <TimeFilters
        filters={FILTERS}
        contextOptions={[{ value: 'ctx-1', label: 'Acme website' }]}
        workerOptions={[{ value: 'w-1', label: 'Ada' }]}
        onChange={onChange}
      />
    )

    await user.selectOptions(screen.getByLabelText('Context'), 'ctx-1')
    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, contextValue: 'ctx-1' })

    await user.selectOptions(screen.getByLabelText('Worker'), 'w-1')
    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, workerId: 'w-1' })
  })
})
