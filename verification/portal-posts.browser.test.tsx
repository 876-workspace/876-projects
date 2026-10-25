import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { createRoot, type Root } from 'react-dom/client'
import {
  PortalPosts,
  PortalPostReplies,
} from '../src/features/portal/components/portal-post-pages.js'
import '../src/app/globals.css'
const mock = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('../src/lib/client/request.js', () => ({ request: mock.request }))
let root: Root | undefined
afterEach(() => {
  root?.unmount()
  document.body.replaceChildren()
  vi.clearAllMocks()
})
const post = (index: number) => ({
  object: 'portal.discussion' as const,
  id: `post-${index}`,
  projectId: 'prj_1',
  title: 'Post',
  body: `Project post ${index}`,
  pinned: false,
  createdAt: 1,
  updatedAt: 1,
})
const reply = (index: number) => ({
  id: `reply-${index}`,
  body: `Project reply ${index}`,
  authorLabel: 'Raheem',
  ownerLabel: null,
})
for (const width of [390, 1280]) {
  it(`appends portal Posts while retaining the first 25 rows at ${width}px`, async () => {
    await page.viewport(width, 844)
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const initial = {
      object: 'list' as const,
      data: Array.from({ length: 25 }, (_, i) => post(i + 1)),
      has_more: true,
      total_count: null,
      url: '/',
    }
    mock.request.mockResolvedValue({
      data: {
        ...initial,
        data: Array.from({ length: 25 }, (_, i) => post(i + 26)),
        has_more: false,
      },
      error: null,
    })
    root.render(<PortalPosts projectId="prj_1" initial={initial} />)
    await expect
      .element(page.getByText('Project post 1', { exact: true }))
      .toBeInTheDocument()
    const first = host.querySelector('li')
    const location = window.location.href
    await page.getByRole('button', { name: 'Load more', exact: true }).click()
    await expect
      .element(page.getByText('Project post 50', { exact: true }))
      .toBeInTheDocument()
    expect(host.querySelectorAll('li').length).toBe(50)
    expect(host.querySelector('li')).toBe(first)
    expect(window.location.href).toBe(location)
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
  })
  it(`appends portal Replies while preserving the conversation at ${width}px`, async () => {
    await page.viewport(width, 844)
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    mock.request.mockResolvedValue({
      data: {
        items: Array.from({ length: 25 }, (_, i) => reply(i + 26)),
        hasMore: false,
      },
      error: null,
    })
    root.render(
      <PortalPostReplies
        projectId="prj_1"
        postId="dsc_1"
        initial={{
          items: Array.from({ length: 25 }, (_, i) => reply(i + 1)),
          hasMore: true,
        }}
      />
    )
    await expect
      .element(page.getByText('Project reply 1', { exact: true }))
      .toBeInTheDocument()
    const first = host.querySelector('li')
    await page
      .getByRole('button', { name: 'Load more replies', exact: true })
      .click()
    await expect
      .element(page.getByText('Project reply 50', { exact: true }))
      .toBeInTheDocument()
    expect(host.querySelectorAll('li').length).toBe(50)
    expect(host.querySelector('li')).toBe(first)
  })
}
