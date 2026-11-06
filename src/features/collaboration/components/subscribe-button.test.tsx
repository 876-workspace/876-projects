// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('@/lib/client/collaboration', () => ({
  subscriptionsClient: { get: mocks.get, set: mocks.set },
}))

import { SubscribeButton } from './subscribe-button.js'

const sub = (subscribed: boolean) => ({
  data: { subscribed, optedOut: !subscribed },
  error: null,
})

describe('SubscribeButton', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.set.mockReset()
  })
  afterEach(cleanup)

  it('shows loading, then the current state', async () => {
    mocks.get.mockResolvedValue(sub(false))
    render(<SubscribeButton subjectType="work-item" subjectId="PRJ-1" />)
    expect(screen.getByRole('button', { name: /Loading/ })).toBeDisabled()
    expect(
      await screen.findByRole('button', { name: 'Subscribe' })
    ).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('You are not subscribed')
    expect(mocks.get).toHaveBeenCalledWith('work-item', 'PRJ-1')
  })

  it('subscribes and unsubscribes', async () => {
    mocks.get.mockResolvedValue(sub(false))
    mocks.set.mockResolvedValueOnce(sub(true)).mockResolvedValueOnce(sub(false))
    render(<SubscribeButton subjectType="project" subjectId="prj_1" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Subscribe' }))
    await userEvent.click(
      await screen.findByRole('button', { name: 'Unsubscribe' })
    )
    expect(mocks.set).toHaveBeenNthCalledWith(1, 'project', 'prj_1', true)
    expect(mocks.set).toHaveBeenNthCalledWith(2, 'project', 'prj_1', false)
    expect(await screen.findByRole('button', { name: 'Subscribe' })).toBeEnabled()
  })

  it('keeps the state and reports an update failure', async () => {
    mocks.get.mockResolvedValue(sub(true))
    mocks.set.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Denied.' },
    })
    render(<SubscribeButton subjectType="work-item" subjectId="PRJ-1" />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Unsubscribe' })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Denied.')
    expect(screen.getByRole('button', { name: 'Unsubscribe' })).toBeEnabled()
  })

  it('reports a load failure without offering the action', async () => {
    mocks.get.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Gone.' },
    })
    render(<SubscribeButton subjectType="work-item" subjectId="PRJ-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Gone.')
    expect(
      screen.getByRole('button', { name: 'Subscription unavailable' })
    ).toBeDisabled()
  })
})
