// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { WebhookEventPicker } from './webhook-event-picker.js'

function eventCheckbox(label: string): HTMLElement {
  return screen.getByRole('checkbox', { name: label })
}

describe('WebhookEventPicker', () => {
  afterEach(cleanup)

  it('checks the default-selected events', () => {
    render(
      <WebhookEventPicker
        options={['issue.created', 'time.logged']}
        defaultSelected={['time.logged']}
      />
    )
    expect(eventCheckbox('time.logged')).toBeChecked()
    expect(eventCheckbox('issue.created')).not.toBeChecked()
  })

  it('checks an event when its label is clicked', () => {
    render(<WebhookEventPicker options={['issue.created']} />)
    fireEvent.click(screen.getByText('issue.created'))
    expect(eventCheckbox('issue.created')).toBeChecked()
  })
})
