import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DeliveryCatalog } from './delivery-catalog.js'

describe('DeliveryCatalog', () => {
  it('renders each catalog group as a card from database catalog props', () => {
    render(
      <DeliveryCatalog
        providers={[
          { key: 'openai', name: 'OpenAI', iconKey: 'providers/openai' },
        ]}
        harnesses={[
          {
            key: 'codex-cli',
            name: 'Codex CLI',
            iconKey: 'harnesses/codex-cli',
          },
        ]}
        models={[
          {
            key: 'gpt-6.2-sol',
            name: 'GPT-6.2 Sol',
            providerKey: 'openai',
            iconKey: null,
          },
        ]}
        routes={[{ key: 'native', name: 'Native' }]}
        harnessRoutes={[{ harnessKey: 'codex-cli', routeKey: 'native' }]}
      />
    )

    for (const title of ['Providers', 'Harnesses', 'Models']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    expect(screen.getByText('GPT-6.2 Sol')).toBeInTheDocument()
    expect(screen.getByText('Codex CLI')).toBeInTheDocument()
    expect(screen.getByText('Native')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open AI runtime catalogue' })
    ).toHaveAttribute('href', '/runs/ai-catalog')
    const cards = document.querySelectorAll('[data-slot="card"]')
    expect(cards.length).toBeGreaterThanOrEqual(3)
  })
})
