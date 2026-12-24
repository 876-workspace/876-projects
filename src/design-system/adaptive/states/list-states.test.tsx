// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AccessState, ErrorState } from './list-states'

afterEach(cleanup)

describe('list states', () => {

  it('names the section and offers nothing that would fail without access', () => {
    render(<AccessState section="Users" />)
    expect(screen.getByRole('status')).toHaveTextContent(
      "You don't have access to Users"
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('does not move focus to a state', () => {
    const before = document.activeElement
    render(<ErrorState onRetry={() => {}} />)
    expect(document.activeElement).toBe(before)
  })
})
