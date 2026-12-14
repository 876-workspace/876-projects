import { describe, expect, it, vi } from 'vitest'
import { registerGoalCommentTools } from './goal-comment-tools.js'
import type { Config } from './config.js'

const comment = {
  object: 'projects.goal-comment',
  id: 'comment_1',
  goalId: 'goal_1',
  authorUserId: 'user_1',
  body: 'A useful update.',
  createdAt: 100,
  updatedAt: 100,
} as const

function setup(config: Partial<Config> = {}) {
  const list = vi.fn(async () => ({
    data: { object: 'list', data: [comment], has_more: false },
    error: null,
  }))
  const create = vi.fn(async () => ({ data: comment, error: null }))
  const handlers = new Map<string, (input: unknown) => Promise<unknown>>()
  registerGoalCommentTools(
    {
      registerTool: (
        key: string,
        def: { inputSchema: { parse: (v: unknown) => unknown } },
        handler: (v: unknown) => Promise<unknown>
      ) => handlers.set(key, (input) => handler(def.inputSchema.parse(input))),
    } as never,
    { goals: { comments: { create, list } } } as never,
    { organizationId: 'org_1', defaultUserId: 'user_1', ...config } as Config
  )
  return { handlers, list, create }
}

describe('Goal comment operations', () => {
  it('forwards the organization and Goal and returns the API’s comments', async () => {
    const { handlers, list } = setup()
    const result = await handlers.get('goal_comment.list')!({ goal: 'goal_1' })
    expect(list).toHaveBeenCalledExactlyOnceWith('org_1', 'goal_1')
    expect(result).toMatchObject({ structuredContent: { comments: [comment] } })
  })

  it('uses the configured user as the author and rejects caller-supplied attribution', async () => {
    const { handlers, create } = setup()
    const run = handlers.get('goal_comment.create')!
    expect(() =>
      run({ goal: 'goal_1', body: comment.body, authorUserId: 'other' })
    ).toThrow()
    expect(create).not.toHaveBeenCalled()
    expect(await run({ goal: 'goal_1', body: comment.body })).toMatchObject({
      structuredContent: { comment },
    })
    expect(create).toHaveBeenCalledExactlyOnceWith('org_1', 'goal_1', {
      body: comment.body,
      authorUserId: 'user_1',
    })
  })

  it.each([
    { scopes: ['projects:read'] },
    { defaultUserId: undefined },
    { delegationToken: 'delegated-test' },
  ])(
    'requires write scope and a nondelegated signed-in user',
    async (config) => {
      const { handlers, create } = setup(config)
      expect(
        await handlers.get('goal_comment.create')!({
          goal: 'goal_1',
          body: comment.body,
        })
      ).toMatchObject({ isError: true })
      expect(create).not.toHaveBeenCalled()
    }
  )
})
