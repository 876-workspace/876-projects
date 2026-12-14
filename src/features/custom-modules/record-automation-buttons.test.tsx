// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request }))
import { RecordAutomationButtons } from './record-automation-buttons.js'

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('lists record buttons first and reuses the request identity after a transport failure', async () => {
  request.mockResolvedValueOnce({
    data: [{ id: 'arl_1', name: 'Mark reviewed' }],
    error: null,
  })
  request.mockResolvedValueOnce({
    data: null,
    error: { message: 'No connection' },
  })
  request.mockResolvedValueOnce({ data: { queued: true }, error: null })
  render(<RecordAutomationButtons moduleId="cmod_1" recordId="cmodr_1" />)
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Record automations' }))
  const run = await screen.findByRole('button', { name: 'Run Mark reviewed' })
  expect(request.mock.calls[0]).toEqual([
    '/api/custom-modules/cmod_1/records/cmodr_1/automation-buttons',
    { cache: 'no-store' },
  ])
  fireEvent.click(run)
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection')
  fireEvent.click(run)
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Mark reviewed was queued.'
  )
  const body = JSON.parse(request.mock.calls[1]?.[1]?.body)
  expect(body.ruleId).toBe('arl_1')
  expect(body.requestId).toMatch(/^[a-f0-9-]+$/i)
  expect(JSON.parse(request.mock.calls[2]?.[1]?.body)).toEqual(body)
})
