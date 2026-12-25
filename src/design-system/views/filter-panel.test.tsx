// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RESOURCE_VIEWS } from '@876/projects/views'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FilterPanel } from './filter-panel'

afterEach(cleanup)

describe('FilterPanel', () => {
  it('shows the view conditions and applies nothing that nobody chose', async () => {
    const onApply = vi.fn()
    render(
      <FilterPanel
        open
        fields={RESOURCE_VIEWS['projects.issues']!.fields}
        filter={undefined}
        viewConditions={{
          view: 'Active issues',
          conditions: ['State category is Backlog'],
        }}
        onApply={onApply}
        onCancel={vi.fn()}
      />
    )
    expect(
      await screen.findByText('State category is Backlog')
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith(undefined)
  })
})
