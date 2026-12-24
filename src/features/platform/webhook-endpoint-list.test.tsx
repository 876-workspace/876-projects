// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { WebhookEndpointList } from './webhook-endpoint-list.js'
import type { WebhookEndpoint } from './types.js'

function makeEndpoint(overrides?: Partial<WebhookEndpoint>): WebhookEndpoint {
  return {
    object: 'projects.webhook-endpoint',
    id: 'whe_1',
    url: 'https://example.com/hooks/projects',
    eventTypes: ['issue.created', 'issue.updated'],
    enabled: true,
    consecutiveFailures: 0,
    hasSecret: true,
    updatedAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('WebhookEndpointList', () => {
  afterEach(cleanup)

  it('flags five or more consecutive failures', () => {
    render(
      <WebhookEndpointList
        endpoints={[makeEndpoint({ consecutiveFailures: 5 })]}
      />
    )
    const flagged = screen.getByText('5')
    expect(flagged).toHaveClass('text-destructive')
  })

  it('does not flag fewer than five failures', () => {
    render(
      <WebhookEndpointList
        endpoints={[makeEndpoint({ consecutiveFailures: 2 })]}
      />
    )
    expect(screen.getByText('2')).not.toHaveClass('text-destructive')
  })
})
