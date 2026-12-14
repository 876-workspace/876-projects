// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { IssueTemplate } from '@876/projects/contracts'

import { TeamIssueTemplatesManager } from './team-issue-templates-manager.js'

function template(id: string, name: string, teamId: string | null): IssueTemplate {
  return { object: 'projects.issue-template', id, name, description: null, teamId, currentVersion: 1, definition: { schemaVersion: 1, defaults: { titlePrefix: 'Bug:' }, subIssues: [{ title: 'Triage' }] }, createdAt: 1, updatedAt: 1 } as IssueTemplate
}
const states = [{ key: 'todo', name: 'Todo' }]
const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)
afterEach(() => { cleanup(); fetchMock.mockReset() })
const reply = (data: unknown, status = 200) => Promise.resolve(Response.json({ data, error: null }, { status }))

describe('TeamIssueTemplatesManager', () => {
  it('shows an empty state', () => {
    render(<TeamIssueTemplatesManager teamId="t1" initialTemplates={[]} initialDefaults={null} states={states} canManage />)
    expect(screen.getByText(/no Issue templates yet/i)).toBeTruthy()
  })

  it('hides write controls from non-managers', () => {
    render(<TeamIssueTemplatesManager teamId="t1" initialTemplates={[template('a', 'Bug', 't1')]} initialDefaults={null} states={states} canManage={false} />)
    expect(screen.queryByRole('button', { name: 'New template' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit Bug' })).toBeNull()
  })

  it('creates a template with a sub-issue blueprint and live preview', async () => {
    fetchMock.mockReturnValueOnce(reply(template('n', 'Incident', 't1'), 201))
    render(<TeamIssueTemplatesManager teamId="t1" initialTemplates={[]} initialDefaults={null} states={states} canManage types={[{ key: 'bug', name: 'Bug' }]} labels={[{ id: 'label_1', name: 'Support' }]} people={[{ userId: 'user_1', label: 'Alex' }]} />)
    await userEvent.click(screen.getByRole('button', { name: 'New template' }))
    await userEvent.type(screen.getByLabelText('Name'), 'Incident')
    await userEvent.type(screen.getByLabelText('Title prefix'), 'INC:')
    await userEvent.selectOptions(screen.getByLabelText('Default type'), 'bug')
    await userEvent.selectOptions(screen.getByLabelText('Default assignee'), 'user_1')
    await userEvent.selectOptions(screen.getByLabelText('Default labels'), 'label_1')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Description' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add sub-issue' }))
    await userEvent.type(screen.getByLabelText('Sub-issue 1 title'), 'Write postmortem')
    const preview = screen.getByRole('region', { name: 'Template preview' })
    expect(preview.textContent).toContain('INC: Your title')
    expect(preview.textContent).toContain('Write postmortem')
    await userEvent.click(screen.getByRole('button', { name: 'Save template' }))
    expect(await screen.findByText(/Saved Incident as version 1/)).toBeTruthy()
    const call = fetchMock.mock.calls[0]
    expect(String(call[0])).toBe('/api/issue-templates')
    expect(JSON.parse(String(call[1].body))).toMatchObject({ name: 'Incident', teamId: 't1', definition: { requiredFields: ['description'], defaults: { titlePrefix: 'INC:', typeKey: 'bug', assigneeUserId: 'user_1', labelIds: ['label_1'] }, subIssues: [{ title: 'Write postmortem' }] } })
  })

  it('surfaces a server error', async () => {
    fetchMock.mockReturnValueOnce(Promise.resolve(Response.json({ data: null, error: { code: 'projects/workflow-state-invalid-for-team', message: 'bad' } }, { status: 422 })))
    render(<TeamIssueTemplatesManager teamId="t1" initialTemplates={[template('a', 'Bug', 't1')]} initialDefaults={null} states={states} canManage />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit Bug' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save template' }))
    expect(await screen.findByText(/not part of this Team workflow/)).toBeTruthy()
  })

  it('opts a Team into default templates', async () => {
    fetchMock.mockReturnValueOnce(reply({ object: 'projects.team-issue-template-defaults', teamId: 't1', enabled: true, memberTemplateId: null, nonMemberTemplateId: null, updatedAt: 1 }))
    render(<TeamIssueTemplatesManager teamId="t1" initialTemplates={[template('a', 'Bug', 't1')]} initialDefaults={null} states={states} canManage />)
    await userEvent.click(screen.getByLabelText('Apply default templates'))
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/teams/t1/issue-template-defaults')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ enabled: true })
    expect(await screen.findByText('Default templates saved.')).toBeTruthy()
  })
})
