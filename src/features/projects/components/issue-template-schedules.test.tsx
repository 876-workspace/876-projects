/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IssueTemplateSchedules } from './issue-template-schedules.js'

const api = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: api }))

const props = {
  projectId: 'project 1',
  templateId: 'tpl/1',
  title: 'Weekly review',
}
const url = '/api/projects/project%201/issue-template-schedules/tpl%2F1'
const item = {
  id: 'sch',
  templateVersion: 4,
  title: 'Weekly review',
  interval: 'weekly',
  status: 'active',
  nextRunAt: Date.parse('2099-02-14T14:30:00Z') / 1000,
}

beforeEach(() => api.mockReset())
afterEach(cleanup)

describe('Recurring Issue schedule controls', () => {
  it('creates a schedule via UTC without submitting the Issue form', async () => {
    api
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: item, error: null })
    const submit = vi.fn()
    render(
      <form onSubmit={submit}>
        <IssueTemplateSchedules {...props} />
      </form>
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Repeat from this template' })
    )
    expect(api.mock.calls[0][0]).toBe(url)
    const create = await screen.findByRole('button', {
      name: 'Create schedule',
    })
    await vi.waitFor(() =>
      expect((create as HTMLButtonElement).disabled).toBe(false)
    )
    fireEvent.change(screen.getByLabelText('First run (UTC)'), {
      target: { value: '2099-02-14T14:30' },
    })
    fireEvent.click(create)
    expect(
      await screen.findByText('Schedule created. No Issue was created now.')
    ).toBeTruthy()
    expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({
      title: props.title,
      interval: 'weekly',
      firstRunAt: item.nextRunAt,
    })
    expect(submit).not.toHaveBeenCalled()
  })

  it('pauses exactly the selected owned schedule', async () => {
    api
      .mockResolvedValueOnce({ data: [item], error: null })
      .mockResolvedValueOnce({ data: { paused: true }, error: null })
    render(<IssueTemplateSchedules {...props} />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Repeat from this template' })
    )
    fireEvent.click(
      await screen.findByRole('button', { name: 'Pause Weekly review' })
    )
    expect(await screen.findByText('Paused')).toBeTruthy()
    expect(api.mock.calls[1][1]).toMatchObject({
      method: 'PATCH',
      body: '{"scheduleId":"sch"}',
    })
  })
})
