import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(url)
  }),
  access: vi.fn(),
  context: vi.fn(),
}))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@/lib/clients/projects', () => ({ projects: {} }))
vi.mock('@/features/collaboration/components/discussion-data', () => ({
  ProjectPostsData: () => null,
  PostThreadData: () => null,
}))
import LegacyFeed from '@/app/(app)/projects/[projectId]/discussions/page'
import LegacyThread from '@/app/(app)/projects/[projectId]/discussions/[discussionId]/page'
import PostsPage from '@/app/(app)/projects/[projectId]/posts/page'
import ThreadPage from '@/app/(app)/projects/[projectId]/posts/[postId]/page'
beforeEach(() => {
  vi.clearAllMocks()
})
it('temporarily redirects legacy feed and thread IDs to canonical Posts routes', async () => {
  await expect(
    LegacyFeed({ params: Promise.resolve({ projectId: 'prj 1' }) })
  ).rejects.toThrow('/projects/prj%201/posts')
  await expect(
    LegacyThread({
      params: Promise.resolve({ projectId: 'prj_1', discussionId: 'dsc_1' }),
    })
  ).rejects.toThrow('/projects/prj_1/posts/dsc_1')
})
it('enforces existing access at both canonical destinations', async () => {
  mocks.access.mockRejectedValue(new Error('no-access'))
  await expect(
    PostsPage({ params: Promise.resolve({ projectId: 'prj_1' }) })
  ).rejects.toThrow('no-access')
  await expect(
    ThreadPage({
      params: Promise.resolve({ projectId: 'prj_1', postId: 'dsc_1' }),
    })
  ).rejects.toThrow('no-access')
  expect(mocks.access).toHaveBeenCalledWith({
    module: 'projects',
    permission: 'projects.view',
  })
  expect(mocks.context).not.toHaveBeenCalled()
})
