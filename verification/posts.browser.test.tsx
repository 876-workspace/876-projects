import { afterEach, expect, it, vi } from 'vitest'
import { page, userEvent, commands } from 'vitest/browser'
import { createRoot, type Root } from 'react-dom/client'
import type { Discussion, DiscussionList } from '@876/projects'
import {
  PostFeed,
  PostThread,
} from '../src/features/collaboration/components/post-feed.js'
import { FloatingGlobalAdd } from '../src/components/shell/global-add.js'
import '../src/app/globals.css'
const mocks = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => mocks,
  usePathname: () => '/projects/prj_1/posts',
}))
vi.mock('../src/lib/client/collaboration.js', () => ({
  discussionsClient: {
    create: async () => ({ data: { id: 'dsc_1' }, error: null }),
    reply: async () => ({ data: { id: 'reply_1' }, error: null }),
  },
}))
const rootPost: Discussion = {
  object: 'projects.discussion',
  id: 'dsc_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  title: null,
  body: 'Keep Live View visible when an agent disconnects.',
  authorUserId: 'usr_1',
  pinned: true,
  locked: false,
  clientVisible: false,
  postCount: 1,
  lastReplyAt: 200,
  createdAt: 100,
  updatedAt: 100,
}
const initial: DiscussionList = {
  object: 'list',
  data: [rootPost],
  has_more: false,
  total_count: null,
  url: '/',
}
const scope = {
  orgId: 'org_1',
  userId: 'usr_1',
  projectId: 'prj_1',
  labels: { usr_1: 'Raheem' },
  canEdit: false,
}
let root: Root | undefined
afterEach(() => {
  root?.unmount()
  document.body.replaceChildren()
  localStorage.clear()
})
for (const width of [390, 768, 1280])
  it(`provides one compose control, a usable dialog/sheet and focus restoration at ${width}px`, async () => {
    await page.viewport(width, 844)
    document.body.style.cssText = 'margin:0;padding:16px'
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    root.render(
      <>
        <PostFeed {...scope} initial={initial} />
        <FloatingGlobalAdd actions={[]} enabled={false} />
      </>
    )
    const compose = page.getByRole('button', { name: 'New post', exact: true })
    await expect.element(compose).toBeVisible()
    await compose.click()
    const dialog = page.getByRole('dialog', { name: 'New post', exact: true })
    await expect.element(dialog).toBeVisible()
    const element = document.querySelector<HTMLElement>('[role="dialog"]')!
    const bounds = element.getBoundingClientRect()
    expect(bounds.left).toBeGreaterThanOrEqual(0)
    expect(bounds.right).toBeLessThanOrEqual(width + 1)
    expect(element.contains(document.activeElement)).toBe(true)
    await page.getByRole('textbox').fill('A saved draft')
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await expect.element(dialog).not.toBeInTheDocument()
    await expect
      .poll(
        () =>
          (document.activeElement as HTMLElement)?.getAttribute('aria-label') ??
          document.activeElement?.textContent
      )
      .toBe('New post')
    await compose.click()
    await expect.element(page.getByRole('textbox')).toHaveValue('A saved draft')
    expect(await commands.auditPostComposer()).toEqual([])
    // Repeated Tab stays in the modal, Escape restores the trigger.
    const user = userEvent.setup()
    for (let index = 0; index < 8; index++) {
      await user.keyboard('{Tab}')
      await expect
        .poll(() =>
          document
            .querySelector('[role="dialog"]')
            ?.contains(document.activeElement)
        )
        .toBe(true)
    }
    expect(
      element.contains(document.activeElement) ||
        document
          .querySelector('[role="dialog"]')
          ?.contains(document.activeElement)
    ).toBe(true)
    await user.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
  })
it('hides the shell + on a thread and exposes a single reply action', async () => {
  await page.viewport(390, 844)
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  root.render(
    <>
      <PostThread
        {...scope}
        root={rootPost}
        initialReplies={{
          object: 'list',
          data: [],
          has_more: false,
          total_count: null,
          url: '/',
        }}
      />
      <FloatingGlobalAdd
        actions={[{ label: 'New issue', href: '/issues/new' }]}
      />
    </>
  )
  await expect
    .element(page.getByRole('button', { name: 'Reply…', exact: true }))
    .toBeVisible()
  expect(document.querySelector('button[aria-label="Create new"]')).toBeNull()
  await page.getByRole('button', { name: 'Reply…', exact: true }).click()
  await expect
    .element(page.getByRole('dialog', { name: 'Replying to Raheem' }))
    .toBeVisible()
})
