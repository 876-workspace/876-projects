import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
const enabled = process.env.PROJECTS_POSTS_DB_TESTS === '1'
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten_posts_test' }),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: async () => ({ id: 'prj_posts_test' }),
}))
vi.mock('../../delivery/index.js', () => ({
  retrieveExecution: async () => ({
    data: {
      id: 'exe_1',
      runId: 'run_1',
      harnessKey: 'codex-cli',
      modelKey: 'gpt-6',
      modelProviderKey: 'openai',
    },
    error: null,
  }),
  retrieveRun: async () => ({
    data: {
      id: 'run_1',
      projectId: 'prj_posts_test',
      createdByUserId: 'usr_owner',
    },
    error: null,
  }),
}))
vi.mock('../../collaboration/index.js', async () => {
  const content = await import('../../collaboration/comment-content.js')
  const { validateExecutionAuthor } =
    await import('../../collaboration/execution-authorship.js')
  return {
    ...content,
    validateExecutionAuthor,
    ensureFollows: vi.fn(),
    notifyMentionedUsers: vi.fn(),
    mentionedUserIds: () => [],
  }
})
const { prisma, disconnectDb } = await import('../../../db/index.js')
const service = await import('../discussions.service.js')
const repository = await import('../discussions.repository.js')
const schemas = await import('../discussions.schemas.js')

describe.skipIf(!enabled)(
  'Posts persistence against isolated PostgreSQL',
  () => {
    beforeAll(async () => {
      await prisma.tenant.create({
        data: {
          id: 'ten_posts_test',
          organizationId: 'org_posts_test',
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
      await prisma.project.create({
        data: {
          id: 'prj_posts_test',
          tenantId: 'ten_posts_test',
          name: 'Posts test',
          key: 'POSTS',
          slug: 'posts',
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
    })
    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: 'ten_posts_test' } })
      await disconnectDb()
    })
    it('accepts optional title compatibility and enforces body limits', () => {
      expect(
        schemas.createDiscussionBodySchema.safeParse({ body: 'Body' }).success
      ).toBe(true)
      expect(
        schemas.createDiscussionBodySchema.safeParse({
          title: 'Legacy',
          body: 'Body',
        }).success
      ).toBe(true)
      expect(
        schemas.createDiscussionBodySchema.safeParse({ body: '  ' }).success
      ).toBe(false)
      expect(
        schemas.createDiscussionBodySchema.safeParse({
          body: 'x'.repeat(20000),
        }).success
      ).toBe(true)
      expect(
        schemas.createDiscussionBodySchema.safeParse({
          body: 'x'.repeat(20001),
        }).success
      ).toBe(false)
    })
    it('enforces concurrent root and reply retry uniqueness with actual database constraints', async () => {
      const input = {
        body: 'Body-only root',
        authorUserId: 'usr_test',
        requestId: crypto.randomUUID(),
      }
      const roots = await Promise.all(
        Array.from({ length: 5 }, () =>
          service.createDiscussion('org_posts_test', 'prj_posts_test', input)
        )
      )
      expect(new Set(roots.map((result) => result.data?.id)).size).toBe(1)
      const root = roots[0].data!
      expect(root.title).toBeNull()
      const reply = {
        body: 'Reply',
        authorUserId: 'usr_test',
        requestId: crypto.randomUUID(),
      }
      const replies = await Promise.all(
        Array.from({ length: 5 }, () =>
          service.createPost('org_posts_test', 'prj_posts_test', root.id, reply)
        )
      )
      expect(replies.every((result) => result.error === null)).toBe(true)
      expect(new Set(replies.map((result) => result.data?.id)).size).toBe(1)
      const feed = await service.listDiscussions(
        'org_posts_test',
        'prj_posts_test',
        {}
      )
      expect(
        feed.data?.items.find((item) => item.id === root.id)
      ).toMatchObject({ postCount: 1, lastReplyAt: replies[0].data!.createdAt })
      await prisma.discussion.update({
        where: { id: root.id },
        data: { locked: true },
      })
      expect(
        (
          await service.createPost(
            'org_posts_test',
            'prj_posts_test',
            root.id,
            { ...reply, requestId: crypto.randomUUID() }
          )
        ).error?.code
      ).toBe('projects/discussion-locked')
      expect(
        (
          await service.createPost(
            'org_posts_test',
            'prj_posts_test',
            root.id,
            reply
          )
        ).data?.id
      ).toBe(replies[0].data!.id)
    })
    it('preserves execution identity and human owner, and requires explicit agent root authorization', async () => {
      const input = {
        body: 'Agent-produced work',
        authorExecutionId: 'exe_1',
        requestId: crypto.randomUUID(),
      }
      expect(
        (
          await service.createDiscussion(
            'org_posts_test',
            'prj_posts_test',
            input
          )
        ).error?.code
      ).toBe('projects/invalid-request')
      const result = await service.createDiscussion(
        'org_posts_test',
        'prj_posts_test',
        { ...input, agentRootAuthorized: true }
      )
      expect(result.data?.actor).toMatchObject({
        kind: 'agent',
        userId: null,
        label: 'Codex',
        ownerUserId: 'usr_owner',
        executionId: 'exe_1',
        agentIdentityId: 'codex-cli',
      })
      const reply = await service.createPost(
        'org_posts_test',
        'prj_posts_test',
        result.data!.id,
        input
      )
      expect(reply.data?.actor).toMatchObject({
        kind: 'agent',
        ownerUserId: 'usr_owner',
      })
    })
    it('includes an old pin beyond 100 roots and paginates equal timestamps deterministically', async () => {
      await prisma.discussion.createMany({
        data: Array.from({ length: 140 }, (_, index) => ({
          id: `dsc_page_${String(index).padStart(3, '0')}`,
          tenantId: 'ten_posts_test',
          projectId: 'prj_posts_test',
          title: null,
          body: 'Page test',
          pinned: index === 0,
          createdAt: index === 0 ? 0n : 100n,
          updatedAt: 100n,
        })),
      })
      let cursor: string | undefined
      const ids: string[] = []
      do {
        const rows = await repository.listDiscussions(
          'ten_posts_test',
          'prj_posts_test',
          { limit: 17, startingAfter: cursor, includeDeleted: false }
        )
        const page = rows.slice(0, 17)
        ids.push(...page.map((row) => row.id))
        cursor = rows.length > 17 ? page.at(-1)!.id : undefined
      } while (cursor)
      expect(ids[0]).toBe('dsc_page_000')
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids.filter((id) => id.startsWith('dsc_page_'))).toHaveLength(140)
      const pageIds = ids.filter(
        (id) => id.startsWith('dsc_page_') && id !== 'dsc_page_000'
      )
      expect(pageIds).toEqual([...pageIds].sort().reverse())
    })
    it('paginates replies chronologically with stable ties and ignores deleted replies', async () => {
      await prisma.discussionPost.createMany({
        data: Array.from({ length: 39 }, (_, index) => ({
          id: `dpt_page_${String(index).padStart(3, '0')}`,
          tenantId: 'ten_posts_test',
          discussionId: 'dsc_page_000',
          body: 'Reply',
          createdAt: 100n,
          updatedAt: 100n,
          deletedAt: index === 0 ? 101n : null,
        })),
      })
      let cursor: string | undefined
      const ids: string[] = []
      do {
        const rows = await repository.listPosts('dsc_page_000', {
          limit: 7,
          startingAfter: cursor,
        })
        const page = rows.slice(0, 7)
        ids.push(...page.map((row) => row.id))
        cursor = rows.length > 7 ? page.at(-1)!.id : undefined
      } while (cursor)
      expect(ids).toHaveLength(38)
      expect(ids).toEqual([...ids].sort())
      expect(
        (await repository.replyMetadata(['dsc_page_000'])).get('dsc_page_000')
      ).toEqual({ count: 38, lastReplyAt: 100 })
    })
  }
)
