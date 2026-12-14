// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RecordExternalWork } from './record-external-work.js'

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('Record outside work', () => {
  it('records one canonical GitHub PR with its report, then shows the execution', async () => {
    const request = vi.fn(async () =>
      Response.json({ data: { id: 'agex_1' } }, { status: 201 })
    )
    vi.stubGlobal('fetch', request)
    render(<RecordExternalWork runId="imprun_1" issueId="iss_1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Record outside work' }))
    fireEvent.change(screen.getByLabelText('Agent'), {
      target: { value: 'claude-duet' },
    })
    fireEvent.change(screen.getByLabelText('Model'), {
      target: { value: 'Reported exact model' },
    })
    fireEvent.change(screen.getByLabelText('Pull request'), {
      target: { value: 'https://github.com/Org/Repo/pull/4?tab=files' },
    })
    fireEvent.change(screen.getByLabelText('Report (Markdown)'), {
      target: { value: 'Changes sent for review.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record work' }))
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/runs/executions/agex_1')
    )
    expect(request).toHaveBeenCalledWith(
      '/api/delivery/runs/imprun_1/external-executions',
      expect.objectContaining({
        body: JSON.stringify({
          harness: 'claude-duet',
          model: 'Reported exact model',
          issueId: 'iss_1',
          pullRequestUrl: 'https://github.com/org/repo/pull/4',
          reportMarkdown: 'Changes sent for review.',
        }),
      })
    )
  })
})
