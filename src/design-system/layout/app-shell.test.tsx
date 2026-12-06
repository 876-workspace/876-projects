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

  it('keeps document scrolling on phones and scopes h-svh overflow lock to desktop', () => {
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

    // On phone (< md) the window scrolls so iOS Safari can collapse chrome and
    // fixed bottom bars sit above the home indicator instead of floating in a
    // 100svh overflow-hidden box.
    expect(wrapper).toHaveClass('min-h-dvh', 'md:h-svh', 'md:overflow-hidden')
    expect(wrapper).not.toHaveClass('h-svh', 'overflow-hidden')

    expect(content).toHaveClass('md:h-svh', 'md:overflow-hidden')
    expect(content).not.toHaveClass('h-svh', 'overflow-hidden')

    expect(body).toHaveClass('md:overflow-hidden')
    expect(body).not.toHaveClass('overflow-hidden')

    expect(main).toHaveClass('md:overflow-y-auto')
    expect(main).not.toHaveClass('overflow-y-auto')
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

  it('mounts MobileDock outside AppShellMain in Shell', () => {
    const shellSource = readFileSync(
      resolve(process.cwd(), 'src/components/shell/shell.tsx'),
      'utf8'
    )
    const mainClose = shellSource.indexOf('</AppShellMain>')
    const dockPos = shellSource.indexOf('<MobileDock')
    expect(mainClose).toBeGreaterThan(-1)
    expect(dockPos).toBeGreaterThan(mainClose)
  })
})
