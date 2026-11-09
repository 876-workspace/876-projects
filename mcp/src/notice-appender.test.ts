import { describe, expect, it, vi } from 'vitest'
import {
  createNoticeAppender,
  shouldForceNoticeCheck,
  withNoticeAppender,
  type ToolResult,
} from './notice-appender.js'
import type { ExecutionNotice } from '@876/projects/notices'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { McpServer } from '@modelcontextprotocol/server'

describe('notice-appender', () => {
  const baseConfig: Config = {
    secretKey: 'test-secret',
    apiUrl: 'http://localhost:3000',
    organizationId: 'org_test',
    principal: {
      role: 'orchestrator',
      scopeVersion: 2,
      grant: {
        executionId: 'agex_parent_1',
        runId: 'run_1',
        issueIds: [],
      },
      capabilities: null,
      expiresAt: 9999999999,
    },
  }

  const sampleNotice = (
    id: string,
    createdAt: number,
    summary = 'claude/sonnet worker on Brief P2 (task_1): connected and working.'
  ): ExecutionNotice => ({
    id,
    tenantId: 'tenant_1',
    recipientExecutionId: 'agex_parent_1',
    subjectExecutionId: 'task_1',
    kind: 'child.connected',
    summary,
    payload: {},
    dedupeKey: `connected:${id}`,
    createdAt,
    seenAt: null,
  })

  describe('shouldForceNoticeCheck', () => {
    it('forces check for delegate*, delegation_*, and session*', () => {
      expect(shouldForceNoticeCheck('delegate')).toBe(true)
      expect(shouldForceNoticeCheck('delegation_status')).toBe(true)
      expect(shouldForceNoticeCheck('delegation_wait')).toBe(true)
      expect(shouldForceNoticeCheck('session_start')).toBe(true)
      expect(shouldForceNoticeCheck('session_update')).toBe(true)
      expect(shouldForceNoticeCheck('session_end')).toBe(true)
      expect(shouldForceNoticeCheck('sessions_list')).toBe(true)

      expect(shouldForceNoticeCheck('issues_list')).toBe(false)
      expect(shouldForceNoticeCheck('guidance_get')).toBe(false)
    })
  })

  describe('createNoticeAppender', () => {
    it('appends notices to tool result and marks them seen', async () => {
      const currentTime = 100_000
      const now = () => currentTime
      const listNoticesMock = vi.fn().mockResolvedValue({
        data: {
          object: 'list',
          data: [sampleNotice('n1', 100, 'worker 1: connected and working.')],
          has_more: false,
          total_count: 1,
        },
        error: null,
      })
      const seenNoticesMock = vi.fn().mockResolvedValue({
        data: { seen: ['n1'], count: 1 },
        error: null,
      })

      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: seenNoticesMock,
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const appender = createNoticeAppender(client, baseConfig, { now })

      const toolResult: ToolResult = {
        content: [{ type: 'text', text: 'Original result' }],
      }

      const decorated = await appender.decorate('issues_list', toolResult)

      expect(listNoticesMock).toHaveBeenCalledWith(
        'org_test',
        'agex_parent_1',
        expect.objectContaining({ unseen: true, limit: 20 })
      )
      expect(seenNoticesMock).toHaveBeenCalledWith(
        'org_test',
        'agex_parent_1',
        { ids: ['n1'] },
        expect.anything()
      )

      expect(decorated.content).toHaveLength(2)
      expect(decorated.content![0]).toEqual({
        type: 'text',
        text: 'Original result',
      })
      expect(decorated.content![1].text).toContain('876 notices:')
      expect(decorated.content![1].text).toContain(
        'worker 1: connected and working.'
      )
    })

    it('delivers a notice once when another channel already marked it seen', async () => {
      // Incident replay row 18: a shared store both the hook and this appender claim from.
      const unseen = new Map([['n1', sampleNotice('n1', 100)]])
      const client = {
        delivery: {
          executions: {
            notices: {
              list: vi.fn(async () => ({
                data: {
                  object: 'list',
                  data: [...unseen.values()],
                  has_more: false,
                  total_count: unseen.size,
                },
                error: null,
              })),
              seen: vi.fn(
                async (_org: string, _id: string, body: { ids: string[] }) => ({
                  data: {
                    seen: body.ids.filter((id) => unseen.delete(id)),
                    count: 1,
                  },
                  error: null,
                })
              ),
            },
          },
        },
      } as unknown as ProjectsOperatorClient
      const appender = createNoticeAppender(client, baseConfig, {
        now: () => 100_000,
      })
      const first = await appender.decorate('delegation_status', {
        content: [{ type: 'text', text: 'a' }],
      })
      const second = await appender.decorate('delegation_status', {
        content: [{ type: 'text', text: 'b' }],
      })
      expect(first.content).toHaveLength(2)
      expect(second.content).toHaveLength(1)
    })

    it('respects the 15 s debounce for ordinary tools', async () => {
      let currentTime = 100_000
      const now = () => currentTime
      const listNoticesMock = vi.fn().mockResolvedValue({
        data: { object: 'list', data: [], has_more: false, total_count: 0 },
        error: null,
      })
      const seenNoticesMock = vi.fn()

      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: seenNoticesMock,
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const appender = createNoticeAppender(client, baseConfig, { now })

      // Call 1: checks
      await appender.decorate('issues_list', { content: [] })
      expect(listNoticesMock).toHaveBeenCalledTimes(1)

      // Call 2 at +5s: skipped because < 15s
      currentTime += 5_000
      await appender.decorate('issues_list', { content: [] })
      expect(listNoticesMock).toHaveBeenCalledTimes(1)

      // Call 3 at +16s: checks because >= 15s
      currentTime += 11_000 // total +16s from first check
      await appender.decorate('issues_list', { content: [] })
      expect(listNoticesMock).toHaveBeenCalledTimes(2)
    })

    it('immediately checks for delegate* and session_* calls regardless of debounce', async () => {
      let currentTime = 100_000
      const now = () => currentTime
      const listNoticesMock = vi.fn().mockResolvedValue({
        data: { object: 'list', data: [], has_more: false, total_count: 0 },
        error: null,
      })
      const seenNoticesMock = vi.fn()

      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: seenNoticesMock,
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const appender = createNoticeAppender(client, baseConfig, { now })

      // Call 1
      await appender.decorate('issues_list', { content: [] })
      expect(listNoticesMock).toHaveBeenCalledTimes(1)

      // Call 2 after 1 second but with 'delegation_status' (forced)
      currentTime += 1_000
      await appender.decorate('delegation_status', { content: [] })
      expect(listNoticesMock).toHaveBeenCalledTimes(2)

      // Call 3 after 1 second with 'session_update' (forced)
      currentTime += 1_000
      await appender.decorate('session_update', { content: [] })
      expect(listNoticesMock).toHaveBeenCalledTimes(3)
    })

    it('fails open when notice list fails or times out', async () => {
      const listNoticesMock = vi
        .fn()
        .mockRejectedValue(new Error('Network timeout'))
      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: vi.fn(),
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const appender = createNoticeAppender(client, baseConfig)
      const originalResult: ToolResult = {
        isError: false,
        content: [{ type: 'text', text: 'Important output' }],
      }

      const decorated = await appender.decorate('issues_list', originalResult)
      expect(decorated).toEqual(originalResult)
    })

    it('never alters error flag or structuredContent when decorating an error result', async () => {
      const listNoticesMock = vi.fn().mockResolvedValue({
        data: {
          object: 'list',
          data: [sampleNotice('n1', 100, 'worker: done')],
          has_more: false,
          total_count: 1,
        },
        error: null,
      })
      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: vi
                .fn()
                .mockResolvedValue({ data: { seen: ['n1'], count: 1 } }),
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const appender = createNoticeAppender(client, baseConfig)
      const errorResult: ToolResult = {
        isError: true,
        content: [{ type: 'text', text: 'Tool failed with bad input' }],
        structuredContent: { error: { code: 'projects/invalid-argument' } },
      }

      const decorated = await appender.decorate('issues_list', errorResult)
      expect(decorated.isError).toBe(true)
      expect(decorated.structuredContent).toEqual({
        error: { code: 'projects/invalid-argument' },
      })
      expect(decorated.content![0].text).toBe('Tool failed with bad input')
      expect(decorated.content![1].text).toContain('876 notices:')
    })

    it('skips fetching when no execution is bound', async () => {
      const listNoticesMock = vi.fn()
      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: vi.fn(),
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const configWithoutPrincipal: Config = {
        secretKey: 'sec',
        apiUrl: 'http://localhost:3000',
        organizationId: 'org_test',
      }

      const appender = createNoticeAppender(client, configWithoutPrincipal, {
        executionId: () => undefined,
      })

      const result = await appender.decorate('issues_list', { content: [] })
      expect(listNoticesMock).not.toHaveBeenCalled()
      expect(result).toEqual({ content: [] })
    })
  })

  describe('withNoticeAppender', () => {
    it('wraps server.registerTool to decorate tool calls', async () => {
      const listNoticesMock = vi.fn().mockResolvedValue({
        data: {
          object: 'list',
          data: [sampleNotice('n1', 100, 'worker: finished.')],
          has_more: false,
          total_count: 1,
        },
        error: null,
      })
      const client = {
        delivery: {
          executions: {
            notices: {
              list: listNoticesMock,
              seen: vi
                .fn()
                .mockResolvedValue({ data: { seen: ['n1'], count: 1 } }),
            },
          },
        },
      } as unknown as ProjectsOperatorClient

      const server = new McpServer({ name: 'test', version: '1' })
      const wrapped = withNoticeAppender(server, client, baseConfig)

      wrapped.registerTool('test_tool', {}, () => {
        return { content: [{ type: 'text', text: 'Success' }] }
      })

      // Find registered tool handler
      // @ts-expect-error accessing private property for testing
      const registered = server._registeredTools['test_tool']
      const res = await registered.handler({})

      expect(res.content).toHaveLength(2)
      expect(res.content[0].text).toBe('Success')
      expect(res.content[1].text).toContain('876 notices:')
      expect(res.content[1].text).toContain('worker: finished.')
    })
  })
})
