/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DependencyOrderPolicyForm } from './dependency-order-policy-form.js'
const api = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: api }))
afterEach(() => {
  cleanup()
  api.mockReset()
})
describe('Dependency order settings', () => {
  it('saves the hard stop and announces it once the API confirms', async () => {
    api.mockResolvedValue({ data: { policy: 'block' }, error: null })
    render(<DependencyOrderPolicyForm initial="warn" />)
    const button = screen.getByRole('button', {
      name: 'Save dependency order setting',
    }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.change(
      screen.getByLabelText('When work is out of dependency order'),
      { target: { value: 'block' } }
    )
    fireEvent.click(button)
    expect((await screen.findByRole('status')).textContent).toBe(
      'Dependency order setting saved.'
    )
    expect(api.mock.calls[0][0]).toBe('/api/dependency-order-policy')
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ policy: 'block' })
  })
  it('shows the API error and keeps the choice unsaved', async () => {
    api.mockResolvedValue({
      data: null,
      error: { code: 'auth/forbidden', message: 'You can’t change this.' },
    })
    render(<DependencyOrderPolicyForm initial="warn" />)
    fireEvent.change(
      screen.getByLabelText('When work is out of dependency order'),
      { target: { value: 'block' } }
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Save dependency order setting' })
    )
    expect((await screen.findByRole('alert')).textContent).toBe(
      'You can’t change this.'
    )
  })
})
