import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DeliveryCatalog } from './delivery-catalog'

describe('DeliveryCatalog', () => {
  it('renders each catalog group as a card', () => {
    render(<DeliveryCatalog />)

    for (const title of ['Providers', 'Harnesses', 'Models']) {
      expect(
        screen.getByRole('heading', { name: title })
      ).toBeInTheDocument()
    }
    const cards = document.querySelectorAll('.rounded-card')
    expect(cards.length).toBeGreaterThanOrEqual(3)
  })
})
