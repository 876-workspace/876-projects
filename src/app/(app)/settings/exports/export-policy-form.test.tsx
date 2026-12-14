/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExportPolicyForm } from './export-policy-form.js'
const api = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: api }))
afterEach(() => { cleanup(); api.mockReset() })
describe('Workspace export settings', () => {
  it('saves the reduced export role and does not announce a result until verified', async () => {
    api.mockResolvedValue({ data: { policy: 'admins-only' }, error: null })
    render(<ExportPolicyForm initial="existing-access" />)
    const button = screen.getByRole('button', { name: 'Save export policy' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Who can export'), { target: { value: 'admins-only' } })
    fireEvent.click(button)
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ policy: 'admins-only' })
    expect(button.disabled).toBe(true)
  })
})
