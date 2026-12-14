/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IssueIntakeForm as Form } from '@876/projects/contracts'
const requestMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: requestMock }))
import { IssueIntakeForm } from './issue-intake-form'

const form: Form = {
  object: 'projects.issue-intake-form',
  id: 'intake_1',
  name: 'Request form',
  description: null,
  closedAt: null,
  createdAt: 1,
  questions: [
    { key: 'title', label: 'Product', kind: 'text', required: true },
    {
      key: 'urgency',
      label: 'Urgency',
      kind: 'select',
      required: true,
      options: ['Normal', 'Soon'],
    },
  ],
}

afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

describe('Issue intake submission', () => {
  it('sends a stable retry key and exact answers, then links the Triage issue', async () => {
    const user = userEvent.setup()
    requestMock
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Connection lost' },
      })
      .mockResolvedValueOnce({
        data: { issueId: 'iss_x', identifier: 'TRI-12' },
        error: null,
      })
    render(<IssueIntakeForm form={form} />)
    await user.type(screen.getByLabelText('Issue title'), 'Invoice help')
    await user.type(screen.getByLabelText('Product (required)'), 'Invoice')
    await user.selectOptions(
      screen.getByLabelText('Urgency (required)'),
      'Soon'
    )
    await user.click(screen.getByRole('button', { name: 'Send to Triage' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Connection lost'
    )
    await user.click(screen.getByRole('button', { name: 'Send to Triage' }))
    const first = JSON.parse(requestMock.mock.calls[0]?.[1].body)
    const second = JSON.parse(requestMock.mock.calls[1]?.[1].body)
    expect(first).toEqual(second)
    expect(first).toMatchObject({
      requestId: expect.any(String),
      title: 'Invoice help',
      answers: { title: 'Invoice', urgency: 'Soon' },
    })
    expect(
      await screen.findByRole('link', { name: 'View TRI-12' })
    ).toHaveAttribute('href', '/issues/TRI-12')
    expect(
      screen.queryByRole('button', { name: 'Send to Triage' })
    ).not.toBeInTheDocument()
  })
})
