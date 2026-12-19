/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AppShell,
  AppShellBody,
  AppShellContent,
  AppShellMain,
} from './app-shell'

describe('AppShell phone layout contract', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('scrolls the document on compact and keeps the fixed frame above it', () => {
    const { container } = render(
      <AppShell>
        <AppShellContent>
          <AppShellBody>
            <AppShellMain>Page body</AppShellMain>
          </AppShellBody>
        </AppShellContent>
      </AppShell>
    )

    const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]')!
    const content = container.querySelector('[data-slot="app-shell-content"]')!
    const body = container.querySelector('[data-slot="app-shell-body"]')!
    const main = container.querySelector('[data-slot="app-shell-main"]')!

    // On compact the window scrolls (Console D07) so iOS Safari can collapse
    // its chrome; the top bar and dock are position: fixed. Medium and
    // expanded keep the fixed frame with <main> as the scroller.
    expect(wrapper).toHaveClass(
      'h-svh',
      'overflow-hidden',
      'compact:h-auto',
      'compact:min-h-dvh',
      'compact:overflow-visible'
    )
    expect(content).toHaveClass(
      'h-svh',
      'overflow-hidden',
      'compact:h-auto',
      'compact:overflow-visible'
    )
    expect(body).toHaveClass('overflow-hidden', 'compact:overflow-visible')
    expect(main).toHaveClass(
      'overflow-y-auto',
      'compact:overflow-y-visible',
      // The top bar's reserve sits in flow; the bottom clears the dock.
      'compact:pt-0',
      'compact:pb-(--console-dock-clearance)'
    )
  })

  it('keeps phone.css from coercing main into a scroll container and strips native button chrome inside PageTitle', () => {
    const phoneCss = readFileSync(
      resolve(process.cwd(), 'src/design-system/theme/phone.css'),
      'utf8'
    )
    expect(phoneCss).toContain('overflow-x: clip;')
    expect(phoneCss).not.toMatch(
      /\[data-console-main\]\s*\{[^}]*overflow-x:\s*hidden/
    )
    expect(phoneCss).toContain("[data-slot='page-title'] button")
    expect(phoneCss).toContain('appearance: none;')
  })

  it('renders the phone shell at the top of AppShellMain, before the page', () => {
    const shellSource = readFileSync(
      resolve(process.cwd(), 'src/components/shell/shell.tsx'),
      'utf8'
    )
    const mainOpen = shellSource.indexOf('<AppShellMain>')
    const phoneShell = shellSource.indexOf('<PhoneShell')
    const children = shellSource.indexOf('{children}', phoneShell)
    const mainClose = shellSource.indexOf('</AppShellMain>')
    expect(mainOpen).toBeGreaterThan(-1)
    expect(phoneShell).toBeGreaterThan(mainOpen)
    expect(children).toBeGreaterThan(phoneShell)
    expect(mainClose).toBeGreaterThan(children)
  })
})
