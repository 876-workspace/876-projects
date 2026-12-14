/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicSharingForm } from './public-sharing-form.js'
const api = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: api }))
beforeEach(() => api.mockReset())
afterEach(cleanup)

describe('Public sharing controls', () => {
  it('saves only explicitly selected Teams in the restrictive mode', async () => {
    const data = { mode: 'approved-lead-teams', teamIds: ['a'] }
    api.mockResolvedValue({ data, error: null })
    render(
      <PublicSharingForm
        initial={{ mode: 'allow', teamIds: [] }}
        teams={[
          { id: 'a', name: 'Design' },
          { id: 'b', name: 'Finance' },
        ]}
      />
    )
    fireEvent.change(screen.getByLabelText('Public release changelogs'), {
      target: { value: data.mode },
    })
    fireEvent.click(screen.getByLabelText('Design'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Save public sharing policy' })
    )
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual(data)
  })
  it('does not require Teams to load before turning off all anonymous publishing', async () => {
    api.mockResolvedValue({ data: { mode: 'off', teamIds: [] }, error: null })
    render(
      <PublicSharingForm
        initial={{ mode: 'allow', teamIds: [] }}
        teams={null}
      />
    )
    fireEvent.change(screen.getByLabelText('Public release changelogs'), {
      target: { value: 'off' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Save public sharing policy' })
    )
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(api.mock.calls[0][1]).toMatchObject({
      body: '{"mode":"off","teamIds":[]}',
    })
  })
})
