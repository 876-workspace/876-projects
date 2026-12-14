import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  deletedSchema,
  issueSchema,
  issueTemplateListSchema,
  issueTemplateSchema,
  issueTemplateScheduleSchema,
  issueTemplateScheduleListSchema,
  teamIssueTemplateDefaultsSchema,
} from '../types.js'
import { testCredential } from '../test-credential.js'
import { createIssueTemplatesResource } from './issue-templates.js'

describe('issue templates resource', () => {
  const requestMock = vi.mocked(request)
  const resource = createIssueTemplatesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const definition = { schemaVersion: 1 as const, defaults: {} }
  const base = '/v1/organizations/org_1/issue-templates'

  beforeEach(() => requestMock.mockReset())

  it('lists templates for a Team scope', async () => {
    await resource.list('org_1', { teamId: 'team 1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ method: 'GET', path: `${base}?teamId=team%201` }),
      issueTemplateListSchema
    )
  })

  it('creates, retrieves, updates and deletes a template', async () => {
    await resource.create('org_1', { name: 'Bug', teamId: 't1', definition })
    await resource.retrieve('org_1', 'tpl/1')
    await resource.update('org_1', 'tpl_1', { name: 'Defect' })
    await resource.delete('org_1', 'tpl_1')
    expect(requestMock.mock.calls.map((call) => [call[1].method, call[1].path])).toEqual([
      ['POST', base],
      ['GET', `${base}/tpl%2F1`],
      ['PATCH', `${base}/tpl_1`],
      ['DELETE', `${base}/tpl_1`],
    ])
    expect(requestMock.mock.calls[0][1].body).toEqual({ name: 'Bug', teamId: 't1', definition })
    expect(requestMock.mock.calls[0][2]).toBe(issueTemplateSchema)
    expect(requestMock.mock.calls[3][2]).toBe(deletedSchema)
  })

  it('creates an Issue from a pinned template version', async () => {
    await resource.createIssue('org_1', 'tpl_1', { title: 'Crash', version: 2 }, { actorMembershipId: 'mem_1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: `${base}/tpl_1/issues`,
        body: { title: 'Crash', version: 2 },
        headers: { 'x-actor-membership-id': 'mem_1' },
      }),
      issueSchema
    )
  })

  it('lists, creates, and pauses a Project-scoped schedule', async () => {
    const path = '/v1/organizations/org_1/projects/prj%201/issue-templates/tpl%2F1/schedules'
    const input = { title: 'Review', interval: 'weekly' as const, firstRunAt: 1800000000 }
    await resource.listSchedules('org_1', 'prj 1', 'tpl/1')
    await resource.createSchedule('org_1', 'prj 1', 'tpl/1', input)
    await resource.pauseSchedule('org_1', 'prj 1', 'tpl/1', 'id 1')
    expect(requestMock.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ method: 'GET', path }), issueTemplateScheduleListSchema])
    expect(requestMock.mock.calls[1].slice(1)).toEqual([expect.objectContaining({ method: 'POST', path, body: input }), issueTemplateScheduleSchema])
    expect(requestMock.mock.calls[2][1]).toMatchObject({ method: 'POST', path: `${path}/id%201/pause` })
  })

  it('reads and writes Team default templates', async () => {
    await resource.getTeamDefaults('org_1', 'team_1')
    await resource.putTeamDefaults('org_1', 'team_1', { enabled: true, memberTemplateId: 'tpl_1' })
    expect(requestMock.mock.calls.map((call) => [call[1].method, call[1].path])).toEqual([
      ['GET', '/v1/organizations/org_1/teams/team_1/issue-template-defaults'],
      ['PUT', '/v1/organizations/org_1/teams/team_1/issue-template-defaults'],
    ])
    expect(requestMock.mock.calls[1][2]).toBe(teamIssueTemplateDefaultsSchema)
  })
})
