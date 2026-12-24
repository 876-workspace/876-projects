/** @vitest-environment jsdom */
import { createElement as createActionIcon } from 'react'
import {
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  Plus as ConsoleActionPlus,
} from '@/components/ui/icons'

import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PageBack } from '@/design-system/layout/page'

import { ActionCommandsProvider } from '../actions/action-commands'
import { PhoneActionsRegistry } from '../actions/phone-actions'
import { PageHeaderActions } from '../page-header/page-header-actions'
import { PageChrome, PageChromeProvider } from './page-chrome'
import { PhoneTopBar } from './phone-top-bar'

const { pathname } = vi.hoisted(() => ({ pathname: { current: '/users' } }))

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.current,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

afterEach(() => {
  cleanup()
  pathname.current = '/users'
})

function backs() {
  return document.querySelectorAll('[data-slot="topbar-back"]')
}

function renderAt(path: string, children?: React.ReactNode) {
  pathname.current = path
  return render(
    <ActionCommandsProvider>
      <PhoneActionsRegistry>
        <PageChromeProvider>
          {children}
          <PhoneTopBar />
        </PageChromeProvider>
      </PhoneActionsRegistry>
    </ActionCommandsProvider>
  )
}

describe('PhoneTopBar', () => {
  it('takes its configuration and back from the route by default', () => {
    renderAt('/billing/operations')
    expect(document.querySelector('[data-slot="topbar"]')).toHaveAttribute(
      'data-topbar',
      'pushed-list'
    )
    expect(backs()).toHaveLength(1)
    expect(
      screen.getByRole('link', { name: 'Back to Billing' })
    ).toHaveAttribute('href', '/billing')
  })

  it('has no back on a root screen', () => {
    renderAt('/users')
    expect(backs()).toHaveLength(0)
    expect(document.querySelector('[data-slot="topbar"]')).toHaveAttribute(
      'data-back',
      'false'
    )
  })

  it('draws no bar for a redirect', () => {
    renderAt('/dashboard')
    expect(document.querySelector('[data-slot="topbar"]')).toBeNull()
  })

  it('lets the innermost declaration win, with one back button', () => {
    renderAt(
      '/orgs/acme/members',
      <>
        <PageChrome
          config="record"
          title="Acme"
          back={{ href: '/orgs', label: 'Organizations' }}
        />
        <PageBack href="/orgs/acme" label="Acme" />
      </>
    )
    expect(backs()).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Back to Acme' })).toHaveAttribute(
      'href',
      '/orgs/acme'
    )
    expect(document.querySelector('[data-slot="topbar"]')).toHaveAttribute(
      'data-topbar',
      'record'
    )
  })

  it('calls a back that closes by state', async () => {
    const onClick = vi.fn()
    renderAt(
      '/requests/req_1',
      <PageChrome back={{ label: 'list', onClick }} />
    )
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Back to list' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows one actions capsule with the innermost actions', () => {
    const width = window.innerWidth
    Object.defineProperty(window, 'innerWidth', {
      value: 390,
      configurable: true,
    })
    try {
      renderAt(
        '/users',
        <>
          <PageHeaderActions
            actions={[
              {
                id: 'outer.add',
                label: 'Outer add',
                kind: 'link',
                href: '/outer',
                placement: 'primary',
                icon: createActionIcon(ConsoleActionPlus, {
                  'aria-hidden': true,
                }),
              },
            ]}
          />
          <div>
            <PageHeaderActions
              actions={[
                {
                  id: 'inner.add',
                  label: 'Inner add',
                  kind: 'link',
                  href: '/inner',
                  placement: 'primary',
                  icon: createActionIcon(ConsoleActionPlus, {
                    'aria-hidden': true,
                  }),
                },
                {
                  id: 'inner.export',
                  label: 'Export',
                  kind: 'command',
                  command: 'inner.export',
                  placement: 'overflow',
                  icon: createActionIcon(ConsoleActionArrowDownFromLine, {
                    'aria-hidden': true,
                  }),
                },
              ]}
            />
          </div>
        </>
      )
      const capsules = document.querySelectorAll('[data-slot="topbar-actions"]')
      expect(capsules).toHaveLength(1)
      const names = Array.from(
        capsules[0]!.querySelectorAll<HTMLElement>('a, button')
      ).map((element) => element.getAttribute('aria-label'))
      expect(names).toEqual(['More actions', 'Inner add'])
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        value: width,
        configurable: true,
      })
    }
  })
})
