'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'

import { AccountSheet, getInitials } from '@/components/shell/account-sheet'
import {
  GroupedList,
  GroupedListRow,
  GroupedListSection,
} from '@/design-system/navigation/grouped-list'
import { PageHeader, PageTitle } from '@/design-system/layout/page'
import { DestinationTile } from '@/components/shell/nav-icons'
import { useShellChrome } from '@/components/shell/shell-chrome'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/components/avatar'
import { ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

import { filterSettingsDirectory } from '../_lib/filter-settings-directory'
import { SettingsSearch } from './settings-search'
import type { SettingsNavGroup } from '../_lib/settings-nav.js'

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

/**
 * Projects settings navigation on Console's iOS Settings pattern (D05):
 * inset grouped lists with solid destination icon tiles, 52px rows on phone
 * with inset hairlines and drill-in chevrons. Planned items render disabled
 * with a muted "Planned" value on the right.
 *
 * On phone:
 * - `/settings` renders the Settings index (bold title, account card, inset
 *   grouped lists); `phone.css` hides the duplicate desktop sibling column.
 * - `/settings/<section>` hides this nav on phone so the pushed subpage starts
 *   directly beneath the shell's round back button.
 */
export function SettingsNav({ groups }: { groups: SettingsNavGroup[] }) {
  const pathname = usePathname()
  const [query, setQuery] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)
  const chrome = useShellChrome()
  const isIndex = pathname === '/settings' || pathname === '/settings/'

  const matching = filterSettingsDirectory(groups, query)
  return (
    <nav
      aria-label="Settings"
      data-slot="settings-nav"
      data-settings-view={isIndex ? 'index' : 'subpage'}
      className={cn(
        'flex min-w-0 flex-col gap-5',
        !isIndex && 'max-md:hidden',
        'md:[--console-list-icon:24px] md:[--console-list-row:40px]'
      )}
    >
      {isIndex ? (
        <PageHeader className="md:hidden">
          <PageTitle>Settings</PageTitle>
        </PageHeader>
      ) : null}

      <SettingsSearch
        query={query}
        onChange={setQuery}
        resultCount={matching.reduce(
          (count, group) => count + group.items.length,
          0
        )}
        className={isIndex ? 'md:hidden' : undefined}
      />
      {matching.length === 0 && query.trim() ? (
        <p className="text-fg-muted text-small">
          No settings match your search.
        </p>
      ) : null}
      <GroupedList className="gap-5 md:gap-4">
        {isIndex && chrome && !query.trim() ? (
          <GroupedListSection className="md:hidden">
            <li>
              <AccountSheet
                user={chrome.user}
                userRole={chrome.userRole}
                currentOrg={chrome.currentOrg}
                orgs={chrome.orgs}
                apps={chrome.apps}
                showThemeSwitcher={chrome.uiFeatures.themeSwitcher}
                showOrgSwitcher={chrome.uiFeatures.orgSwitcher}
                showAppSwitcher={chrome.uiFeatures.appSwitcher}
                notificationCount={chrome.notificationCount}
                open={accountOpen}
                onOpenChange={setAccountOpen}
              />
              <button
                type="button"
                aria-label="Open account"
                aria-haspopup="dialog"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen(true)}
                className="ds-grouped-row hover:bg-hover active:bg-hover flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:ring-inset"
              >
                <Avatar className="size-12 after:border-0">
                  {chrome.user.avatar ? (
                    <AvatarImage src={chrome.user.avatar} alt="" />
                  ) : null}
                  <AvatarFallback className="bg-accent-solid text-on-accent text-body font-semibold">
                    {getInitials(chrome.user.name, chrome.user.email)}
                  </AvatarFallback>
                </Avatar>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-fg font-semibold break-words">
                    {chrome.user.name || chrome.user.email}
                  </span>
                  <span className="text-small text-fg-muted truncate">
                    {[
                      chrome.currentOrg.name,
                      chrome.userRole,
                      chrome.user.email,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="text-fg-muted size-4 shrink-0"
                />
              </button>
            </li>
          </GroupedListSection>
        ) : null}

        {matching.map((group) => (
          <GroupedListSection key={group.label} label={group.label}>
            {group.items.map((item) => {
              const tile = (
                <DestinationTile
                  destination={item.icon}
                  fallbackIcon={item.icon}
                  className="md:[&>svg]:size-3.5"
                />
              )

              if (item.availability !== 'available' || !item.href) {
                return (
                  <GroupedListRow
                    key={item.label}
                    icon={tile}
                    title={item.label}
                    value="Planned"
                    disabled
                    chevron={false}
                    rowTitle="Planned"
                    className="md:gap-2.5 md:px-3 md:py-1.5"
                  />
                )
              }

              const active = isActive(pathname, item.href)
              return (
                <GroupedListRow
                  key={item.label}
                  icon={tile}
                  title={item.label}
                  href={item.href}
                  current={active}
                  className="md:gap-2.5 md:px-3 md:py-1.5 md:[&>svg:last-child]:hidden"
                />
              )
            })}
          </GroupedListSection>
        ))}
      </GroupedList>
    </nav>
  )
}
