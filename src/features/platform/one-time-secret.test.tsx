// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { OneTimeSecret } from './one-time-secret.js'

describe('OneTimeSecret', () => {
  afterEach(cleanup)

  it('confirms after copying to the clipboard', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: async (): Promise<void> => undefined },
    })
    render(<OneTimeSecret secret="sk_abc123" />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(
      await screen.findByRole('button', { name: 'Copied' })
    ).toBeInTheDocument()
  })
})
