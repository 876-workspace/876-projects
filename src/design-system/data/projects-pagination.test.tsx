/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ProjectsPagination } from './projects-pagination'

afterEach(cleanup)

describe('ProjectsPagination', () => {
  it('renders count label and active links when previous and next hrefs exist', () => {
    render(
      <ProjectsPagination
        countLabel="Showing 25 issues"
        previousHref="/issues"
        nextHref="/issues?after=cur_2"
        previousLabel="First page"
        nextLabel="Next page"
      />
    )

    expect(screen.getByText('Showing 25 issues')).toBeInTheDocument()
    const prev = screen.getByRole('link', { name: 'First page' })
    const next = screen.getByRole('link', { name: 'Next page' })
    expect(prev).toHaveAttribute('href', '/issues')
    expect(next).toHaveAttribute('href', '/issues?after=cur_2')
    expect(prev.parentElement).not.toHaveClass('max-sm:hidden')
  })

  it('renders disabled buttons and hides controls on phones when single-page', () => {
    render(<ProjectsPagination countLabel="3 plans" />)

    const prev = screen.getByRole('button', { name: 'Previous' })
    const next = screen.getByRole('button', { name: 'Next' })
    expect(prev).toBeDisabled()
    expect(next).toBeDisabled()
    expect(prev.parentElement).toHaveClass('max-sm:hidden')
  })
})
