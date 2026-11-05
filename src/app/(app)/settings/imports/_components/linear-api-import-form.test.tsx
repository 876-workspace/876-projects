// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  startLinear: vi.fn(),
  resumeLinear: vi.fn(),
  create: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}))
vi.mock('@/lib/client', () => ({
  importJobsClient: {
    startLinear: mocks.startLinear,
    resumeLinear: mocks.resumeLinear,
    create: mocks.create,
  },
}))

const { ImportUploadForm } = await import('./import-upload-form.js')

const job = (over: Record<string, unknown> = {}) => ({
  data: {
    id: 'impj_1',
    source: 'linear-api',
    rowCount: 3,
    fetchStatus: 'paused',
    pausedUntil: 1_900_000_000,
    ...over,
  },
  error: null,
})

function openLinear() {
  render(<ImportUploadForm sources={['csv', 'linear-csv']} />)
  fireEvent.change(screen.getByLabelText('Source'), {
    target: { value: 'linear-api' },
  })
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('Linear (API) import source', () => {
  it('uses a password field and sends the token once, then clears it', async () => {
    mocks.startLinear.mockResolvedValue(job({ fetchStatus: 'paused' }))
    openLinear()
    const token = screen.getByLabelText('Linear token') as HTMLInputElement
    expect(token.type).toBe('password')
    fireEvent.change(token, { target: { value: 'lin_api_x' } })
    fireEvent.change(screen.getByLabelText('Token type'), {
      target: { value: 'oauth' },
    })
    fireEvent.change(screen.getByLabelText(/workspace slug/i), {
      target: { value: 'acme' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch from Linear' }))
    await screen.findByText(/Paused by Linear rate limits/)
    expect(mocks.startLinear).toHaveBeenCalledWith({
      token: 'lin_api_x',
      tokenType: 'oauth',
      linearWorkspaceSlug: 'acme',
    })
    expect(document.body.innerHTML).not.toContain('lin_api_x')
  })

  it('resumes a paused job and opens the preview when complete', async () => {
    mocks.startLinear.mockResolvedValue(job())
    mocks.resumeLinear.mockResolvedValue(
      job({ fetchStatus: 'complete', rowCount: 9, pausedUntil: null })
    )
    openLinear()
    fireEvent.change(screen.getByLabelText('Linear token'), {
      target: { value: 't' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch from Linear' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }))
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/settings/imports/impj_1')
    )
    expect(mocks.resumeLinear).toHaveBeenCalledWith('impj_1')
  })

  it('shows an error when the import cannot start', async () => {
    mocks.startLinear.mockResolvedValue({
      data: null,
      error: { code: 'projects/linear-unauthorized', message: 'Token rejected.' },
    })
    openLinear()
    fireEvent.change(screen.getByLabelText('Linear token'), {
      target: { value: 't' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch from Linear' }))
    expect(await screen.findByText('Token rejected.')).toBeInTheDocument()
  })

  it('requires a token', () => {
    openLinear()
    fireEvent.click(screen.getByRole('button', { name: 'Fetch from Linear' }))
    expect(screen.getByText('Enter a Linear API key or OAuth token.')).toBeInTheDocument()
    expect(mocks.startLinear).not.toHaveBeenCalled()
  })
})

describe('Linear CSV workspace slug', () => {
  it('only shows the slug field for the Linear CSV source', () => {
    render(<ImportUploadForm sources={['csv', 'linear-csv']} />)
    expect(screen.queryByLabelText(/workspace slug/i)).toBeNull()
    fireEvent.change(screen.getByLabelText('Source'), {
      target: { value: 'linear-csv' },
    })
    expect(screen.getByLabelText(/workspace slug/i)).toBeInTheDocument()
  })
})
