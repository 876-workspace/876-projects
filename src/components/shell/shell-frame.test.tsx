// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ShellFrameData } from '@/types/shell-frame'

import { useShellChrome } from './shell-chrome.js'
import { FrameShellChrome, ShellFrameProvider } from './shell-frame.js'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/',
}))

function Counts() {
  const chrome = useShellChrome()
  return (
    <p>
      {chrome?.currentOrg.name}: {chrome?.notificationCount} unread
    </p>
  )
}

const frameOf = (viewerKey: string): ShellFrameData => ({
  viewerKey,
  customNavigation: [],
  identity: { name: 'Works', icon: 'star' },
  notificationCount: 4,
  triageCount: null,
  triageTeams: [],
  interaction: {
    shortcuts: true,
    usageRing: true,
    commentSend: 'button',
    commentLinks: 'standard',
    commentCaret: 'standard',
  },
  theme: null,
})

function shell(frame: Promise<ShellFrameData>) {
  return (
    <ShellFrameProvider frame={frame} viewerKey="mine">
      <FrameShellChrome
        value={{
          user: { name: 'A', email: 'a@example.org', avatar: null },
          currentOrg: { id: 'org_1', name: 'Acme', slug: 'acme' },
          orgs: [],
          apps: [],
          uiFeatures: {
            searchBar: true,
            themeSwitcher: true,
            globalAdd: true,
            appSwitcher: true,
            orgSwitcher: true,
          },
        }}
      >
        <Counts />
      </FrameShellChrome>
    </ShellFrameProvider>
  )
}

describe('frame values', () => {
  it('shows the frame before they arrive and fills them in after', async () => {
    let arrive: (frame: ShellFrameData) => void = () => {}
    const view = render(
      shell(new Promise<ShellFrameData>((resolve) => (arrive = resolve)))
    )
    expect(screen.getByText('Acme: 0 unread')).toBeDefined()

    await act(async () => arrive(frameOf('mine')))
    expect(screen.getByText('Works: 4 unread')).toBeDefined()
    view.unmount()
  })

  it('never shows values read for another organization or person', async () => {
    render(shell(Promise.resolve(frameOf('theirs'))))
    await act(async () => {})

    expect(screen.getByText('Acme: 0 unread')).toBeDefined()
  })
})
