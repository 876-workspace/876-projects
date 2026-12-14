import { describe, expect, it, vi } from 'vitest'
import { registerMemberDirectoryTools } from './member-directory-tools.js'

describe('member.list', () => {
  it('forwards project and name and returns both people without picking one', async () => {
    type Runner = (input: unknown) => Promise<unknown>
    let run: Runner | undefined
    const members = [
      {
        userId: 'user_a',
        membershipId: 'mem_a',
        name: 'Dana Lee',
        position: 'Design',
      },
      {
        userId: 'user_b',
        membershipId: 'mem_b',
        name: 'Dana Lee',
        position: 'Engineering',
      },
    ]
    const list = vi.fn(async () => ({
      data: { members, nextStartingAfter: null, directoryIncomplete: false },
      error: null,
    }))
    registerMemberDirectoryTools(
      {
        registerTool: (
          name: string,
          def: { inputSchema: { parse: (input: unknown) => unknown } },
          handler: Runner
        ) => {
          expect(name).toBe('member.list')
          run = (input) => handler(def.inputSchema.parse(input))
        },
      } as never,
      { members: { list } } as never,
      { organizationId: 'org_1' } as never
    )
    const result = await run!({ project: 'SITE', q: 'Dana' })
    expect(list).toHaveBeenCalledExactlyOnceWith('org_1', {
      project: 'SITE',
      q: 'Dana',
      limit: 25,
    })
    expect(result).toMatchObject({ structuredContent: { members } })
  })
})
