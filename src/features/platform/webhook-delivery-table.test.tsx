// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { WebhookDeliveryTable } from './webhook-delivery-table.js'
import type { WebhookDelivery } from './types.js'

function makeDelivery(overrides?: Partial<WebhookDelivery>): WebhookDelivery {
  return {
    object: 'projects.webhook-delivery',
    id: 'whd_1',
    endpointId: 'whe_1',
    eventId: 'evt_1',
    eventType: 'issue.created',
    attempt: 1,
    status: 'succeeded',
    responseCode: 200,
    nextAttemptAt: null,
    createdAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('WebhookDeliveryTable', () => {
  afterEach(cleanup)

  it('renders the attempt and next attempt', () => {
    render(
      <WebhookDeliveryTable
        deliveries={[
          makeDelivery({
            attempt: 3,
            nextAttemptAt: Date.UTC(2026, 2, 4, 10, 0) / 1000,
          }),
        ]}
      />
    )
    expect(within(screen.getByRole('table')).getByText('3')).toBeInTheDocument()
    expect(screen.getByText('Mar 4, 2026 10:00 UTC')).toBeInTheDocument()
  })
})
