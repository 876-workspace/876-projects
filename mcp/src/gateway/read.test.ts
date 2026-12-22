import type { Issue } from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { mockGoal, mockIssue, mockProject } from '../handlers.test-fixtures.js'
import { handleRead } from './read.js'
import {
  allText,
  connectedGateway,
  depsOf,
  extra,
  textOf,
} from './test-support.js'

const comments = {
  object: 'list' as const,
  data: [],
  has_more: false,
  total_count: 0,
  url: '/comments',
}

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

async function gateway() {
  const g = await connectedGateway()
  close = g.close
  vi.spyOn(g.operator.comments, 'list').mockResolvedValue({
    data: comments,
    error: null,
  })
  return g
}

it.each([100, '100'])('rejects issue list limit %s without dispatching', async (limit) => {
  const g = await gateway()
  const list = vi.spyOn(g.operator.issues, 'list')
  const result = await g.client.callTool({
    name: 'projects_read',
    arguments: { resource: 'issue', action: 'list', limit },
  })
  expect(result.isError).toBe(true)
  expect(textOf(result)).toMatch(/limit.*50/i)
  expect(textOf(result)).not.toContain('Unknown resource')
  expect(list).not.toHaveBeenCalled()
})

it.each(['INV', 'INVOICE'])('distinguishes empty issues from an unknown project %s', async (project) => {
  const g = await gateway()
  vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
    data: { object: 'list', data: [], has_more: false, total_count: 0, url: '/issues' },
    error: null,
  })
  const lookup = vi.spyOn(g.operator.projects, 'retrieve').mockResolvedValue(
    project === 'INV'
      ? { data: mockProject, error: null }
      : { data: null, error: { code: 'projects/project-not-found', message: 'Project not found' } }
  )
  const result = await g.client.callTool({
    name: 'projects_read',
    arguments: { resource: 'issue', action: 'list', filter: { project }, limit: 2 },
  })
  expect(lookup).toHaveBeenCalledWith(expect.any(String), project)
  if (project === 'INV') expect(result.isError).not.toBe(true)
  else expect(textOf(result)).toContain('Project not found')
})

const issueAs = (identifier: string): Issue => {
  const num = Number(identifier.split('-')[1])
  return {
    ...mockIssue,
    id: `iss_${num}`,
    identifier,
    number: num,
    title: `Title of ${identifier}`,
  }
}

describe('projects_read', () => {
  it('reads several refs in order and starts with the operation line', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'retrieve').mockImplementation(
      async (_org, ref) => ({ data: issueAs(String(ref)), error: null })
    )
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', refs: ['PROJ-1', 'PROJ-2'] },
    })
    expect(result.isError).not.toBe(true)
    const text = textOf(result)
    expect(text.split('\n')[0]).toBe('issue.get: 2 record(s)')
    expect(text.indexOf('PROJ-1')).toBeLessThan(text.indexOf('PROJ-2'))
    expect(text).toContain('Title of PROJ-1')
    const records = (
      result.structuredContent as { records: { ref: string; ok: boolean }[] }
    ).records
    expect(records.map((r) => r.ref)).toEqual(['PROJ-1', 'PROJ-2'])
  })

  it('reads a Goal by key through refs', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        { data: null, error: { code: 'projects/not-found', message: 'Not found' } },
        { status: 404 }
      )
    )
    const retrieve = vi.spyOn(g.operator.goals, 'retrieve').mockResolvedValue({
      data: {
        ...mockGoal,
        id: 'ms_product',
        key: 'product-modules-and-navigation',
        name: 'Product modules and navigation',
      },
      error: null,
    })
    vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(g.operator.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'goal',
        refs: ['product-modules-and-navigation'],
      },
    })

    expect(result.isError).not.toBe(true)
    expect(retrieve).toHaveBeenCalledWith(
      'org_test_123',
      'product-modules-and-navigation'
    )
    expect(textOf(result)).toContain('goal.get: product-modules-and-navigation')
  })

  it('maps limit onto the operation and a cursor onto its paging name', async () => {
    const g = await gateway()
    const list = vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [issueAs('PROJ-1'), issueAs('PROJ-2')],
        has_more: true,
        total_count: 9,
        url: '/issues',
      },
      error: null,
    })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue',
        action: 'list',
        filter: { status: 'todo' },
        limit: 2,
      },
    })
    expect(list).toHaveBeenCalledWith('org_test_123', {
      status: 'todo',
      limit: 2,
    })
    expect(textOf(result).split('\n')[0]).toBe('issue.list: 2 record(s)')
    expect(textOf(result)).toContain(
      `${issueAs('PROJ-1').identifier} — Title of PROJ-1`
    )
    // The default limit is 10 when none is given.
    await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list' },
    })
    expect(list).toHaveBeenLastCalledWith('org_test_123', { limit: 10 })
  })

  it('passes a cursor to the operation that names it startingAfter', async () => {
    const g = await gateway()
    const list = vi.spyOn(g.operator.issues, 'retrieve')
    list.mockResolvedValue({ data: mockIssue, error: null })
    const paged = vi.spyOn(g.operator.comments, 'list').mockResolvedValue({
      data: comments,
      error: null,
    })
    await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue_comment',
        action: 'list',
        refs: ['PROJ-1'],
        cursor: 'cmt_9',
        limit: 3,
      },
    })
    const call = paged.mock.calls.at(-1)!
    expect(JSON.stringify(call)).toContain('cmt_9')
  })

  it('answers not found the same for a missing record and a forbidden one', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'projects/not-found', message: 'Issue PROJ-9 not found' },
    })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', refs: ['PROJ-9'] },
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('issue.get: PROJ-9\n\nPROJ-9: not found.')

    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'auth/forbidden', message: 'Not allowed' },
    })
    const forbidden = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', refs: ['PROJ-9'] },
    })
    expect(textOf(forbidden)).toBe(textOf(result))
  })

  it('names the right tool for a workflow, a write and a context operation', async () => {
    const g = await gateway()
    const call = async (resource: string, action: string) =>
      textOf(
        await g.client.callTool({
          name: 'projects_read',
          arguments: { resource, action },
        })
      )
    expect(await call('docs', 'check')).toContain(
      'docs.check is a workflow operation; call projects_workflow instead.'
    )
    expect(await call('issue', 'create')).toContain(
      'issue.create is a write operation; call projects_write instead.'
    )
    expect(await call('context', 'assignment')).toContain(
      'context.assignment is a context operation; call projects_context instead.'
    )
    expect(await call('workflow', 'docs.check')).toContain(
      'docs.check is a workflow operation; call projects_workflow instead.'
    )
  })

  it('refuses an operator-only operation and an unknown resource or action', async () => {
    const g = await gateway()
    const call = async (resource: string, action: string) =>
      g.client.callTool({
        name: 'projects_read',
        arguments: { resource, action },
      })
    const cli = await call('agent_routing', 'get')
    expect(cli.isError).toBe(true)
    expect(textOf(cli)).toContain('is an operator action')
    const unknown = await call('nothing', 'get')
    expect(unknown.isError).toBe(true)
    expect(textOf(unknown)).toContain(
      'Unknown resource "nothing". Resources you may use: '
    )
    const noRefs = await call('issue', 'history')
    expect(textOf(noRefs)).not.toContain('has no action')
    const missing = await call('workspace', 'list')
    expect(textOf(missing)).toContain(
      '"workspace" has no action "list". Actions: get.'
    )
  })

  it('reaches reads whose action is not one of the advertised four', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'get_brief', refs: ['PROJ-1'] },
    })
    expect(textOf(result).split('\n')[0]).toBe('issue.get_brief: PROJ-1')
  })

  it('projects summary, detail and fields, and keeps appended notice lines', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const summary = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', refs: ['PROJ-1'] },
    })
    const detail = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', refs: ['PROJ-1'], view: 'detail' },
    })
    expect(JSON.stringify(summary.structuredContent).length).toBeLessThan(
      JSON.stringify(detail.structuredContent).length
    )
    expect(textOf(summary)).toContain(mockIssue.title)
    const fields = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue',
        refs: ['PROJ-1'],
        fields: ['issue.title'],
      },
    })
    expect(textOf(fields)).toContain(
      `issue: ${JSON.stringify({ title: mockIssue.title })}`
    )
    expect(fields.structuredContent).toEqual({
      issue: { title: mockIssue.title },
    })
  })

  it('keeps live-guidance and notice lines after the projected text', async () => {
    const g = await gateway()
    vi.spyOn(g.registry, 'dispatch').mockResolvedValue({
      content: [
        { type: 'text', text: 'long original text '.repeat(200) },
        {
          type: 'text',
          text: 'Guidance updated: projects/process. Notice line.',
        },
      ],
    })
    // A result with no structured content keeps 1,500 characters and the notice.
    const result = await handleRead(
      depsOf(g),
      { resource: 'issue', refs: ['PROJ-1'] },
      extra
    )
    const text = allText(result)
    expect(text).toContain('… (view: "detail" for more)')
    expect(text).toContain('Guidance updated: projects/process. Notice line.')
    expect(text.indexOf('… (view')).toBeLessThan(text.indexOf('Notice line.'))
    expect(textOf(result).length).toBeLessThan(1700)
  })

  it('refuses more than 25 refs', async () => {
    const g = await gateway()
    const result = await handleRead(
      depsOf(g),
      {
        resource: 'issue',
        refs: Array.from({ length: 26 }, (_, i) => `PROJ-${i}`),
      },
      extra
    )
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('Send at most 25 items per call.')
  })

  it('returns entity, name, kind and reason for docs_gap.list in summary view', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.docs, 'gaps').mockResolvedValue({
      data: {
        depth: 'standard',
        totals: { missing: 1, stub: 0, stale: 0, incomplete: 1, ok: 2 },
        unbound: [],
        gaps: [
          {
            entityId: 'swent_1',
            entityKey: 'billing-api',
            entityName: 'Billing API',
            kind: 'endpoint',
            unitKey: null,
            suggestedUnitKey: 'endpoint:apps/api/billing',
            state: 'missing',
            reason: 'Publish an endpoint page covering this route.',
            missingFields: [],
            paths: ['apps/api/src/billing.routes.ts'],
            rule: 'http-route',
          },
          {
            entityId: 'swent_2',
            entityKey: 'invoices',
            entityName: 'Invoices',
            kind: 'concept',
            unitKey: 'concept:apps/api/invoices',
            suggestedUnitKey: 'concept:apps/api/invoices',
            state: 'incomplete',
            reason: 'Missing required fields: audience.',
            missingFields: ['audience'],
            paths: ['apps/api/src/invoices.ts'],
            rule: 'concept',
          },
        ],
        templates: { endpoint: 'EP', concept: 'CON' },
        hasMore: false,
        nextCursor: null,
      },
      error: null,
    })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'docs_gap',
        action: 'list',
        filter: { projectId: 'PROJ' },
      },
    })
    expect(result.isError).not.toBe(true)
    const text = textOf(result)
    expect(text.split('\n')[0]).toBe('docs_gap.list: 2 record(s)')
    expect(text).toContain(
      'billing-api — Billing API (endpoint, missing) — Publish an endpoint page covering this route.'
    )
    expect(text).toContain(
      'invoices — Invoices (concept, incomplete) — Missing required fields: audience.'
    )
    expect(result.structuredContent).toMatchObject({
      gaps: [
        {
          entityId: 'swent_1',
          entityKey: 'billing-api',
          entityName: 'Billing API',
          kind: 'endpoint',
          state: 'missing',
          reason: 'Publish an endpoint page covering this route.',
        },
        {
          entityId: 'swent_2',
          entityKey: 'invoices',
          entityName: 'Invoices',
          kind: 'concept',
          state: 'incomplete',
          reason: 'Missing required fields: audience.',
        },
      ],
    })
  })

  it('pages issue lists past 50 with nextCursor and refuses invalid, cross-org, or unsupported cursors (PROJ-120)', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        { data: null, error: { code: 'projects/not-found', message: 'Not found' } },
        { status: 404 }
      )
    )
    const allIssues = Array.from({ length: 75 }, (_, index) =>
      issueAs(`PROJ-${index + 1}`)
    )
    const listSpy = vi
      .spyOn(g.operator.issues, 'list')
      .mockImplementation(async (orgId, query) => {
        if (orgId !== 'org_test_123') {
          return {
            data: {
              object: 'list',
              data: [],
              has_more: false,
              total_count: 0,
              url: '/issues',
            },
            error: null,
          }
        }
        let start = 0
        if (query?.startingAfter) {
          const found = allIssues.findIndex(
            (issue) => issue.id === query.startingAfter
          )
          if (found < 0) {
            return {
              data: {
                object: 'list',
                data: [],
                has_more: false,
                total_count: allIssues.length,
                url: '/issues',
              },
              error: null,
            }
          }
          start = found + 1
        }
        const limit = query?.limit ?? 25
        const slice = allIssues.slice(start, start + limit)
        return {
          data: {
            object: 'list',
            data: slice,
            has_more: start + slice.length < allIssues.length,
            total_count: allIssues.length,
            url: '/issues',
          },
          error: null,
        }
      })
    vi.spyOn(g.operator.issues, 'retrieve').mockImplementation(
      async (orgId, ref) => {
        if (orgId !== 'org_test_123')
          return {
            data: null,
            error: { code: 'projects/not-found', message: 'Not found' },
          }
        const found = allIssues.find(
          (issue) => issue.id === ref || issue.identifier === ref
        )
        return found
          ? { data: found, error: null }
          : {
              data: null,
              error: { code: 'projects/not-found', message: 'Not found' },
            }
      }
    )

    // Page 1: limit 50 returns 50 issues + nextCursor "iss_50" in text and structuredContent
    const page1 = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list', limit: 50 },
    })
    expect(page1.isError).not.toBe(true)
    expect(textOf(page1).split('\n')[0]).toBe('issue.list: 50 record(s)')
    expect(textOf(page1)).toContain('More: call again with cursor "iss_50".')
    expect(page1.structuredContent).toMatchObject({
      hasMore: true,
      nextCursor: 'iss_50',
    })

    // Page 2: passing cursor "iss_50" pages past 50 and returns issues 51..75
    const page2 = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue',
        action: 'list',
        limit: 50,
        cursor: 'iss_50',
      },
    })
    expect(page2.isError).not.toBe(true)
    expect(listSpy).toHaveBeenLastCalledWith('org_test_123', {
      limit: 50,
      startingAfter: 'iss_50',
    })
    expect(textOf(page2).split('\n')[0]).toBe('issue.list: 25 record(s)')
    expect(textOf(page2)).toContain('PROJ-51 — Title of PROJ-51')
    expect(textOf(page2)).toContain('PROJ-75 — Title of PROJ-75')
    expect(textOf(page2)).not.toContain('PROJ-1 —')
    expect(page2.structuredContent).not.toHaveProperty('nextCursor')

    // Valid last-item cursor returns 0 records cleanly
    const afterLast = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list', cursor: 'iss_75' },
    })
    expect(afterLast.isError).not.toBe(true)
    expect(textOf(afterLast).split('\n')[0]).toBe('issue.list: 0 record(s)')

    // Blank cursor is refused (never returns first page)
    const blankCursor = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list', cursor: '   ' },
    })
    expect(blankCursor.isError).toBe(true)
    expect(textOf(blankCursor)).toContain('Invalid cursor')

    // Nonexistent cursor is refused (never returns first page or silent empty list)
    const bogusCursor = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list', cursor: 'iss_does_not_exist' },
    })
    expect(bogusCursor.isError).toBe(true)
    expect(textOf(bogusCursor)).toContain('Invalid cursor "iss_does_not_exist"')

    // Identifier cursor (PROJ-50 instead of iss_50) is refused
    const keyCursor = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list', cursor: 'PROJ-50' },
    })
    expect(keyCursor.isError).toBe(true)
    expect(textOf(keyCursor)).toContain('Invalid cursor "PROJ-50"')

    // Passing cursor to an operation that does not support pagination is refused
    const unsupported = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue_dependency',
        action: 'list',
        filter: { issue: 'PROJ-1' },
        cursor: 'dep_1',
      },
    })
    expect(unsupported.isError).toBe(true)
    expect(textOf(unsupported)).toContain('does not support cursor pagination')

    // Second organization cannot use org_test_123's cursor
    const otherOrg = await connectedGateway({ organizationId: 'org_other_999' })
    otherOrg.fetchMock.mockImplementation(async () =>
      Response.json(
        { data: null, error: { code: 'projects/not-found', message: 'Not found' } },
        { status: 404 }
      )
    )
    try {
      vi.spyOn(otherOrg.operator.issues, 'list').mockResolvedValue({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: 0,
          url: '/issues',
        },
        error: null,
      })
      vi.spyOn(otherOrg.operator.issues, 'retrieve').mockResolvedValue({
        data: null,
        error: { code: 'projects/not-found', message: 'Not found' },
      })
      const foreignCursor = await otherOrg.client.callTool({
        name: 'projects_read',
        arguments: { resource: 'issue', action: 'list', cursor: 'iss_50' },
      })
      expect(foreignCursor.isError).toBe(true)
      expect(textOf(foreignCursor)).toContain('Invalid cursor "iss_50"')
    } finally {
      await otherOrg.close()
    }
  })

  it('pages goal lists with the cursor returned by the previous page', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        { data: null, error: { code: 'projects/not-found', message: 'Not found' } },
        { status: 404 }
      )
    )
    const goals = [
      { id: 'ms_1', key: 'first' },
      { id: 'ms_2', key: 'second' },
      { id: 'ms_3', key: 'third' },
    ].map((goal) => ({
      object: 'projects.goal' as const,
      tenantId: 'tnt_123',
      projectId: 'prj_console',
      parentGoalId: null,
      name: goal.key,
      description: null,
      status: 'open' as const,
      startDate: null,
      targetDate: null,
      completedAt: null,
      position: 0,
      ownerUserId: null,
      createdAt: 1788400000,
      updatedAt: 1788400000,
      ...goal,
    }))
    vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(g.operator.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })
    const list = vi
      .spyOn(g.operator.goals, 'listAll')
      .mockImplementation(async (_org, query) => {
        const start = query?.after
          ? goals.findIndex((goal) => goal.id === query.after) + 1
          : 0
        const limit = query?.limit ?? 25
        const slice = goals.slice(start, start + limit)
        return {
          data: {
            object: 'list' as const,
            data: slice,
            has_more: start + slice.length < goals.length,
            total_count: goals.length,
            next_cursor: slice.at(-1)?.id,
            url: '/goals/all',
          },
          error: null,
        }
      })

    const first = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'goal', action: 'list', limit: 2 },
    })
    const firstPageCursor = (
      first.structuredContent as { nextCursor?: string } | undefined
    )?.nextCursor
    expect(first.isError).not.toBe(true)
    expect(firstPageCursor).toBe('ms_2')

    const second = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'goal',
        action: 'list',
        limit: 2,
        cursor: firstPageCursor!,
      },
    })
    expect(second.isError).not.toBe(true)
    expect(list).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ limit: 2, after: 'ms_2' })
    )
    expect(
      (second.structuredContent as { goals?: { id: string }[] }).goals?.map(
        (goal) => goal.id
      )
    ).toEqual(['ms_3'])
  })
})

describe('projects_read fields on a list', () => {
  const list = (g: Awaited<ReturnType<typeof gateway>>) =>
    g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue',
        action: 'list',
        fields: ['key', 'title'],
      },
    })

  it('keeps the total count and paging fields when nothing matches', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    const result = await list(g)
    expect(result.structuredContent).toEqual({
      issues: [],
      totalCount: 0,
      hasMore: false,
      nextCursor: null,
    })
    expect(textOf(result)).toContain('totalCount: 0')
  })

  it('keeps the total count and paging fields beside the matched records', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [issueAs('PROJ-1')],
        has_more: false,
        total_count: 1,
        url: '/issues',
      },
      error: null,
    })
    const result = await list(g)
    expect(result.structuredContent).toMatchObject({
      issues: [{ title: 'Title of PROJ-1' }],
      totalCount: 1,
      hasMore: false,
      nextCursor: null,
    })
  })

  it('reads an empty list without a total count as empty', async () => {
    const g = await gateway()
    vi.spyOn(g.registry, 'dispatch').mockResolvedValue({
      content: [{ type: 'text', text: 'none' }],
      structuredContent: { statements: [], hasMore: false },
    })
    const result = await list(g)
    expect(result.structuredContent).toEqual({
      statements: [],
      hasMore: false,
    })
  })
})
