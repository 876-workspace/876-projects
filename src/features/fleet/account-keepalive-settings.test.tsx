import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_KEEP_ALIVE_SETTINGS } from '@876/projects/contracts'
import {
  AccountKeepAliveSettings,
  keepAliveForm,
  keepAliveFromForm,
  suggestedPingFor,
} from './account-keepalive-settings'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('keep-alive suggestedPing prefill', () => {
  it('fills an empty model from the suggestion and keeps a saved one', () => {
    const suggestion = suggestedPingFor('claude')
    expect(
      keepAliveForm(DEFAULT_KEEP_ALIVE_SETTINGS, suggestion)
    ).toMatchObject({
      enabled: false,
      model: 'claude-haiku-5-5',
      effort: 'low',
    })
    const saved = { ...DEFAULT_KEEP_ALIVE_SETTINGS, model: 'mine' }
    expect(keepAliveForm(saved, suggestion)).toMatchObject({
      model: 'mine',
      effort: '',
    })
    expect(suggestedPingFor('opencode')).toBeNull()
  })

  it('reads the form back as a setting', () => {
    const form = keepAliveForm(DEFAULT_KEEP_ALIVE_SETTINGS, null)
    expect(
      keepAliveFromForm({ ...form, times: '06:00, 11:30' }).data
    ).toMatchObject({ model: null, schedule: ['06:00', '11:30'] })
    expect(keepAliveFromForm({ ...form, times: '6' }).success).toBe(false)
  })

  it('loads when opened, shows the prefill and saves only on Save', async () => {
    const saved = {
      ...DEFAULT_KEEP_ALIVE_SETTINGS,
      model: 'claude-haiku-5-5',
      effort: 'low',
    }
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { keepAlive: DEFAULT_KEEP_ALIVE_SETTINGS },
          error: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { keepAlive: saved, offeredModelsRecorded: false },
          error: null,
        }),
      })
    vi.stubGlobal('fetch', fetch)
    const { container } = render(
      <AccountKeepAliveSettings
        accountRef="ref1"
        accountName="Claude"
        harness="claude"
      />
    )
    expect(fetch).not.toHaveBeenCalled()
    const details = container.querySelector('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(await screen.findByLabelText('Model')).toHaveProperty(
      'value',
      'claude-haiku-5-5'
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    fireEvent.submit(
      screen.getByRole('form', { name: 'Keep-alive for Claude' })
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved. No offered models are recorded for this account.'
    )
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/delivery/accounts/ref1/keep-alive',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify(saved),
      })
    )
  })
})
