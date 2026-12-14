/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const requestMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: requestMock }))
import { IssueIntakeManager } from './issue-intake-manager'

afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

describe('Issue intake form authoring', () => {
  it('creates a workspace link from a typed, required question', async () => {
    const user = userEvent.setup()
    requestMock.mockResolvedValue({
      data: { id: 'intake_1', name: 'New requests', closedAt: null },
      error: null,
    })
    render(<IssueIntakeManager initial={[]} />)
    await user.type(screen.getByLabelText('Form name'), 'New requests')
    await user.click(screen.getByRole('button', { name: 'Add question' }))
    await user.type(screen.getByLabelText('Question label'), 'Product')
    await user.click(screen.getByLabelText('Required'))
    await user.click(screen.getByRole('button', { name: 'Create intake form' }))
    expect(
      await screen.findByRole('link', { name: 'Open form' })
    ).toHaveAttribute('href', '/intake/intake_1')
    const [path, request] = requestMock.mock.calls[0]!
    expect(path).toBe('/api/issue-intake')
    expect(JSON.parse(request.body)).toEqual({
      name: 'New requests',
      questions: [
        { key: 'q-1', label: 'Product', required: true, kind: 'text' },
      ],
    })
  })
})
