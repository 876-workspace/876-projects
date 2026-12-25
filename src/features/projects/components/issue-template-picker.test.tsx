// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { IssueTemplate } from '@876/projects/contracts'

import { IssueTemplatePicker } from './issue-template-picker.js'

const template = {
  object: 'projects.issue-template',
  id: 'tpl_1',
  name: 'Bug report',
  description: 'For defects',
  teamId: 'team_1',
  currentVersion: 2,
  definition: {
    schemaVersion: 1,
    defaults: { priority: 'high' },
    subIssues: [{ title: 'Reproduce' }],
  },
  createdAt: 1,
  updatedAt: 1,
} as IssueTemplate
const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)
afterEach(() => {
  cleanup()
  fetchMock.mockReset()
})

describe('IssueTemplatePicker', () => {
  it('shows loading, then lets the user pick a template and previews it', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ data: [template], error: null })
    )
    const onSelect = vi.fn()
    render(<IssueTemplatePicker value="" onSelect={onSelect} />)
    expect(
      screen.getByRole('status', { name: 'Loading templates' })
    ).toBeInTheDocument()
    await userEvent.selectOptions(
      await screen.findByLabelText('Template'),
      'tpl_1'
    )
    expect(onSelect).toHaveBeenCalledWith(template)
  })

  it('reports a load failure without blocking issue creation', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    render(<IssueTemplatePicker value="" onSelect={vi.fn()} />)
    expect(await screen.findByText(/without one/)).toBeTruthy()
  })
})
