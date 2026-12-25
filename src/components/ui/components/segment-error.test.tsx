import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SegmentError } from './segment-error.js'

function serverError(digest?: string) {
  return Object.assign(
    new Error('An error occurred in the Server Components render.'),
    digest === undefined ? {} : { digest }
  )
}

describe('SegmentError', () => {
  const retry = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('omits the reference line when the error carries no digest', () => {
    render(<SegmentError error={serverError()} retry={retry} />)

    expect(screen.queryByText(/^Reference/)).not.toBeInTheDocument()
  })

  it('does not render the raw error message', () => {
    render(<SegmentError error={serverError('42')} retry={retry} />)

    expect(
      screen.queryByText('An error occurred in the Server Components render.')
    ).not.toBeInTheDocument()
  })

  it('calls retry exactly once per click', () => {
    render(<SegmentError error={serverError('42')} retry={retry} />)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(retry).toHaveBeenCalledTimes(1)
    expect(retry).toHaveBeenCalledWith()
  })
})
