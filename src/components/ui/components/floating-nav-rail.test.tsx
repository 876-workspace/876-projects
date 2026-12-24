import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from './tooltip.js'
import { FloatingNavRailToggle } from './floating-nav-rail.js'

describe('FloatingNavRail', () => {

  it('notifies the consumer when its presentation toggle is pressed', () => {
    const onExpandedChange = vi.fn()

    render(
      <TooltipProvider>
        <FloatingNavRailToggle
          expanded={false}
          onExpandedChange={onExpandedChange}
        />
      </TooltipProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))

    expect(onExpandedChange).toHaveBeenCalledTimes(1)
    expect(onExpandedChange).toHaveBeenCalledWith(true)
  })
})
