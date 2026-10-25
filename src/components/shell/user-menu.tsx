'use client'

import { useState } from 'react'
import type { SidebarUserMenuUser } from '@/components/ui/components/sidebar-user-menu'
import {
  ArrowDownFromLine,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Moon,
  Sun,
  SunMoon,
} from '@/components/ui/icons'
import { useTheme } from '@/components/ui/components/theme'

import { request } from '@/lib/client/request'
import {
  ProjectsPopover,
  ProjectsPopoverContent,
  ProjectsPopoverTrigger,
} from '@/design-system/overlays/projects-popover'

const ACCOUNT_CENTER_PATH = '/app'

const MENU_ITEMS = [
  {
    href: '/install',
    label: 'Install app',
  },
]

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim()
  const words = source.split(/\s+/).filter(Boolean)
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

const rowClass =
  'hover:bg-surface-2 focus-visible:outline-info flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-small font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 [&_svg]:size-4 [&_svg]:shrink-0'

/** Projects-native compact account menu for the mobile sheet header. */
export function UserMenu({
  user,
  showThemeSwitcher,
}: {
  user: SidebarUserMenuUser
  showThemeSwitcher: boolean
}) {
  const [pending, setPending] = useState(false)
  const [view, setView] = useState<'main' | 'appearance'>('main')
  const { theme, setTheme } = useTheme()
  const initials = getInitials(user.name, user.email)
  const accountOrigin = process.env.NEXT_PUBLIC_APP_URL

  async function handleSignOut() {
    if (pending) return
    setPending(true)
    try {
      await request<unknown>('/api/auth/logout', { method: 'POST' })
      window.location.assign('/login')
    } finally {
      setPending(false)
    }
  }

  return (
    <ProjectsPopover
      onOpenChange={(open) => {
        if (!open) setView('main')
      }}
    >
      <ProjectsPopoverTrigger
        aria-label="Open account menu"
        className="hover:bg-surface-2 focus-visible:outline-info data-popup-open:bg-surface-2 flex size-9 cursor-pointer items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span className="bg-surface-2 text-fg-muted text-small relative inline-flex size-8 items-center justify-center overflow-hidden rounded-full font-semibold">
          {user.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatar}
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
          ) : null}
          {initials}
        </span>
      </ProjectsPopoverTrigger>
      <ProjectsPopoverContent
        side="bottom"
        align="end"
        sideOffset={8}
        className="w-72 max-w-[calc(100vw-1rem)]"
      >
        {view === 'main' ? (
          <>
            <div className="px-2 py-1.5">
              <span className="text-fg text-small block truncate font-semibold">
                {user.name}
              </span>
              <span className="text-fg-muted text-caption block truncate">
                {user.email}
              </span>
              {accountOrigin ? (
                <a
                  href={`${accountOrigin.replace(/\/$/, '')}${ACCOUNT_CENTER_PATH}`}
                  className="border-line hover:bg-surface-2 focus-visible:outline-info text-caption mt-2 flex w-full items-center justify-center rounded-full border px-3 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Manage your 876 Account
                </a>
              ) : null}
            </div>

            {showThemeSwitcher ? (
              <button
                type="button"
                onClick={() => setView('appearance')}
                className={rowClass}
              >
                <SunMoon aria-hidden="true" />
                <span className="flex-1 text-left">Appearance</span>
                <ChevronRight aria-hidden="true" className="text-fg-muted" />
              </button>
            ) : null}

            {MENU_ITEMS.map((item) => (
              <a key={item.href} href={item.href} className={rowClass}>
                <ArrowDownFromLine aria-hidden="true" />
                <span className="flex-1 text-left">{item.label}</span>
              </a>
            ))}

            <button
              type="button"
              disabled={pending}
              onClick={() => void handleSignOut()}
              className="text-bad hover:bg-bad-soft focus-visible:outline-info text-small flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0"
            >
              <LogOut aria-hidden="true" />
              {pending ? 'Signing out...' : 'Sign out'}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setView('main')}
              aria-label="Back to account menu"
              className={`${rowClass} font-semibold`}
            >
              <ChevronLeft aria-hidden="true" />
              Appearance
            </button>
            <div
              role="radiogroup"
              aria-label="Appearance"
              className="flex flex-col gap-1 px-1 pb-1"
            >
              {(
                [
                  { value: 'light', label: 'Light', Icon: Sun },
                  { value: 'dark', label: 'Dark', Icon: Moon },
                ] as const
              ).map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={rowClass}
                >
                  <Icon aria-hidden="true" />
                  <span className="flex-1 text-left">{label}</span>
                  {theme === value ? (
                    <span
                      aria-hidden="true"
                      className="bg-good size-1.5 rounded-full"
                    />
                  ) : null}
                </button>
              ))}
            </div>
          </>
        )}
      </ProjectsPopoverContent>
    </ProjectsPopover>
  )
}
