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

it.each([100, '100'])(
  'rejects issue list limit %s without dispatching',
  async (limit) => {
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
  }
)

it.each(['INV', 'INVOICE'])(
  'distinguishes empty issues from an unknown project %s',
  async (project) => {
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
    const lookup = vi.spyOn(g.operator.projects, 'retrieve').mockResolvedValue(
      project === 'INV'
        ? { data: mockProject, error: null }
        : {
            data: null,
            error: {
              code: 'projects/project-not-found',
              message: 'Project not found',
            },
          }
    )
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'issue',
        action: 'list',
        filter: { project },
        limit: 2,
      },
    })
    expect(lookup).toHaveBeenCalledWith(expect.any(String), project)
    if (project === 'INV') expect(result.isError).not.toBe(true)
    else expect(textOf(result)).toContain('Project not found')
  }
)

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
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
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
      view: 'system:all',
      filter: {
        logic: 'and',
        conditions: [{ field: 'status', operator: 'has-any', value: ['todo'] }],
      },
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
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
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
      arguments: {
        resource: 'issue',
        action: 'list',
        cursor: 'iss_does_not_exist',
      },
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
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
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
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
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
      (second.structuredContent as { goals?: { key: string }[] }).goals?.map(
        (goal) => goal.key
      )
    ).toEqual(['third'])
  })
})

it('returns a long Brief body in parts that add up to the whole', async () => {
  const g = await gateway()
  const body = Array.from({ length: 1200 }, (_, i) =>
    `line ${i} `.padEnd(60, '.')
  ).join('\n')
  vi.spyOn(g.operator.delivery.briefs, 'retrieve').mockResolvedValue({
    data: {
      kind: 'implementation',
      object: 'projects.brief',
      id: 'impbrf_1',
      tenantId: 'tnt_1',
      runId: 'imprun_1',
      stepId: null,
      key: 'long',
      title: 'Long',
      bodyMarkdown: body,
      objective: null,
      status: 'ready',
      scopePaths: [],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 0,
      size: null,
      dataLevel: null,
      parentBriefId: null,
      parentSections: [],
      createdAt: 1,
      updatedAt: 1,
    },
    error: null,
  })
  let joined = ''
  let cursor: string | undefined
  let calls = 0
  do {
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'brief',
        refs: ['impbrf_1'],
        view: 'detail',
        ...(cursor ? { cursor } : {}),
      },
    })
    const data = result.structuredContent as {
      brief: { bodyMarkdown: string }
      nextCursor?: string
    }
    expect(data.brief.bodyMarkdown.length).toBeLessThanOrEqual(30_000)
    joined += data.brief.bodyMarkdown
    cursor = data.nextCursor
    calls++
  } while (cursor && calls < 5)
  expect(calls).toBe(3)
  expect(joined).toBe(body)
})

const record = (index: number) => ({
  id: `iss_${index}`,
  identifier: `PROJ-${index}`,
  title: `Title ${index}`,
  state: { id: 'wfs_1', key: 'todo', name: 'Todo' },
})
const children = (count: number) =>
  Array.from({ length: count }, (_, index) => record(index + 1))

/** One `projects_read` call whose operation answers with the given data. */
async function readAs(
  data: Record<string, unknown>,
  args: Record<string, unknown>
) {
  const g = await gateway()
  vi.spyOn(g.registry, 'dispatch').mockResolvedValue({
    content: [{ type: 'text', text: 'handler text' }],
    structuredContent: data,
  })
  return handleRead(depsOf(g), args as never, extra)
}

const goalWith = (count: number) => ({
  goal: { id: 'ms_1', key: 'usage', name: 'Usage', issues: children(count) },
  memberIssueTotalCount: count,
})

describe('lists inside a record', () => {
  it.each([0, 5, 6, 117])(
    'counts %i children, shows five and names the call for the rest',
    async (count) => {
      const result = await readAs(goalWith(count), {
        resource: 'goal',
        refs: ['usage'],
      })
      const { issues } = (
        result.structuredContent as {
          goal: { issues: { count: number; first: unknown[]; more?: string } }
        }
      ).goal
      expect(issues.count).toBe(count)
      expect(issues.first).toHaveLength(Math.min(count, 5))
      // The Issue list matches a Goal by id only, so the call sends the id.
      expect(issues.more).toBe(
        count > 5 ? 'projects_read issue list { goal: "ms_1" }' : undefined
      )
      if (count) {
        expect(issues.first[0]).toEqual({
          key: 'PROJ-1',
          title: 'Title 1',
          status: 'todo',
        })
        expect(textOf(result)).toContain('PROJ-1 — Title 1 (todo)')
      }
    }
  )

  it('keeps the total and the cursor of members that did not all load', async () => {
    const result = await readAs(
      {
        ...goalWith(6),
        memberIssueTotalCount: 5000,
        hasMore: true,
        nextStartingAfter: 'iss_6',
      },
      { resource: 'goal', refs: ['usage'] }
    )
    expect(result.structuredContent).toMatchObject({
      goal: { issues: { count: 5000 } },
      nextStartingAfter: 'iss_6',
    })
  })

  it('shortens nested lists and keeps at most 20 plain values', async () => {
    const result = await readAs(
      {
        run: {
          id: 'imprun_1',
          labels: Array.from({ length: 25 }, (_, i) => `label-${i}`),
          plan: { id: 'pln_1', title: 'Plan', phases: children(7) },
        },
      },
      { resource: 'run', refs: ['imprun_1'] }
    )
    const { run } = result.structuredContent as {
      run: { labels: string[]; plan: { phases: { count: number } } }
    }
    expect(run.labels).toHaveLength(20)
    expect(run.plan.phases.count).toBe(7)
  })

  it('keeps 50 of each list in detail and says what was cut', async () => {
    const result = await readAs(goalWith(117), {
      resource: 'goal',
      refs: ['usage'],
      view: 'detail',
    })
    const data = result.structuredContent as {
      goal: { issues: unknown[] }
      truncated: Record<string, number>
      more: Record<string, string>
    }
    expect(data.goal.issues).toHaveLength(50)
    expect(data.truncated).toEqual({ 'goal.issues': 117 })
    expect(data.more).toEqual({
      'goal.issues': 'projects_read issue list { goal: "ms_1" }',
    })
  })

  it('returns the whole list when fields names it', async () => {
    const result = await readAs(goalWith(117), {
      resource: 'goal',
      refs: ['usage'],
      fields: ['issues'],
    })
    expect(
      (result.structuredContent as { goal: { issues: unknown[] } }).goal.issues
    ).toHaveLength(117)
  })
})

describe('unknown names in fields', () => {
  const issue = { issue: { id: 'iss_1', title: 'Title', dueDate: null } }
  const read = (data: Record<string, unknown>, fields: string[]) =>
    readAs(data, { resource: 'issue', refs: ['PROJ-1'], fields })

  it('returns a null field and names the unknown one in the last line', async () => {
    const result = await read(issue, ['dueDate', 'titel', 'issue.title'])
    expect(result.structuredContent).toEqual({
      issue: { dueDate: null, title: 'Title' },
      unknownFields: [{ name: 'titel', closest: 'title' }],
    })
    expect(textOf(result).split('\n').at(-1)).toBe(
      'Unknown fields: titel (closest: title)'
    )
  })

  it('is an error when every name is unknown', async () => {
    const result = await read(issue, ['titleText', 'nothing'])
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toMatchObject({
      error: { code: 'validation/unknown-fields' },
    })
    expect(textOf(result)).toContain('titleText (closest: title)')
    expect(textOf(result)).toContain('Valid fields: id, title, dueDate, issue.')
  })

  it('reports nothing for an answer without records', async () => {
    const result = await readAs(
      { issues: [] },
      { resource: 'issue', action: 'list', fields: ['nothing'] }
    )
    expect(result.isError).not.toBe(true)
    expect(result.structuredContent).not.toHaveProperty('unknownFields')
  })
})

describe('fields of an Issue', () => {
  const issues = {
    issues: [
      {
        id: 'iss_1',
        identifier: 'PROJ-1',
        title: 'First',
        type: { key: 'bug' },
        state: { key: 'todo' },
        goal: { key: 'usage' },
      },
      {
        id: 'iss_2',
        identifier: 'PROJ-2',
        title: 'Second',
        type: { key: 'feature' },
        state: { key: 'done' },
        goal: { key: 'growth' },
      },
    ],
  }

  it('reads key as the identifier of each Issue', async () => {
    // Regression: PROJ-1488, key selected nested keys instead of the Issue identifier.
    const result = await readAs(issues, {
      resource: 'issue',
      action: 'list',
      fields: ['key'],
    })
    expect(result.structuredContent).toEqual({
      issues: [{ identifier: 'PROJ-1' }, { identifier: 'PROJ-2' }],
    })
  })

  it('keeps a dotted state key unchanged', async () => {
    const result = await readAs(issues, {
      resource: 'issue',
      action: 'list',
      fields: ['state.key'],
    })
    expect(result.structuredContent).toEqual({
      issues: [{ state: { key: 'todo' } }, { state: { key: 'done' } }],
    })
  })

  it('keeps key as the key of a Goal', async () => {
    const result = await readAs(
      {
        goals: [
          { id: 'goal_1', key: 'usage', name: 'Usage' },
          { id: 'goal_2', key: 'growth', name: 'Growth' },
        ],
      },
      { resource: 'goal', action: 'list', fields: ['key'] }
    )
    expect(result.structuredContent).toEqual({
      goals: [{ key: 'usage' }, { key: 'growth' }],
    })
  })
})

describe('list rows', () => {
  const full = {
    ...record(1),
    priority: 'high',
    summary: 's'.repeat(300),
    description: 'long',
    number: 1,
  }

  it('returns a short row and drops an id that the identifier replaces', async () => {
    const result = await readAs(
      { issues: [full] },
      { resource: 'issue', action: 'list' }
    )
    const [row] = (result.structuredContent as { issues: object[] }).issues
    expect(row).toEqual({
      identifier: 'PROJ-1',
      title: 'Title 1',
      state: 'todo',
      priority: 'high',
      summary: `${'s'.repeat(159)}…`,
    })
  })

  it('keeps the id where only the id reads the record', async () => {
    const result = await readAs(
      { briefs: [{ id: 'impbrf_1', key: '01-first', title: 'First' }] },
      { resource: 'brief', action: 'list' }
    )
    expect(result.structuredContent).toEqual({
      briefs: [{ id: 'impbrf_1', key: '01-first', title: 'First' }],
    })
  })

  it('returns the folder of a Plan, and null without one', async () => {
    const result = await readAs(
      {
        plans: {
          object: 'list',
          data: [
            { id: 'pln_1', title: 'Imported', sourceFolder: 'short-reads' },
            { id: 'pln_2', title: 'Written here', sourceFolder: null },
          ],
        },
      },
      { resource: 'plan', action: 'list' }
    )
    expect(result.structuredContent).toMatchObject({
      plans: {
        data: [{ sourceFolder: 'short-reads' }, { sourceFolder: null }],
      },
    })
    const one = await readAs(
      { plan: { id: 'pln_2', title: 'Written here', sourceFolder: null } },
      { resource: 'plan', refs: ['pln_2'] }
    )
    expect(one.structuredContent).toEqual({
      plan: { id: 'pln_2', title: 'Written here', sourceFolder: null },
    })
  })
})
