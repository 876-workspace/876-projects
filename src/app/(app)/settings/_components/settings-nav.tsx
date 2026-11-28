'use client'

import { usePathname } from 'next/navigation'

import { AccountSheet, getInitials } from '@/components/shell/account-sheet'
import {
  GroupedList,
  GroupedListRow,
  GroupedListSection,
} from '@/components/shell/grouped-list'
import { DestinationTile } from '@/components/shell/nav-icons'
import { useShellChrome } from '@/components/shell/shell-chrome'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/components/avatar'
import { ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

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
  const chrome = useShellChrome()
  const isIndex = pathname === '/settings' || pathname === '/settings/'

  return (
    <nav
      aria-label="Settings"
      data-slot="settings-nav"
      data-settings-view={isIndex ? 'index' : 'subpage'}
      className={cn(
        'flex min-w-0 flex-col gap-5',
        !isIndex && 'max-sm:hidden',
        'sm:[--projects-phone-list-icon:24px] sm:[--projects-phone-list-row:40px]'
      )}
    >
      {isIndex ? (
        <header className="projects-page-header sm:hidden">
          <div className="min-w-0 flex-1">
            <h1 className="projects-page-title">Settings</h1>
          </div>
        </header>
      ) : null}

      <GroupedList className="gap-5 sm:gap-4">
        {isIndex && chrome ? (
          <GroupedListSection className="sm:hidden">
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
                trigger={
                  <button
                    type="button"
                    aria-label="Open account"
                    className="projects-grouped-row hover:bg-hover active:bg-hover focus-visible:outline-info flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2"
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
                      className="text-fg-subtle size-4 shrink-0"
                    />
                  </button>
                }
              />
            </li>
          </GroupedListSection>
        ) : null}

        {groups.map((group) => (
          <GroupedListSection key={group.label} label={group.label}>
            {group.items.map((item) => {
              const tile = (
                <DestinationTile
                  destination={item.icon}
                  fallbackIcon={item.icon}
                  className="sm:[&>svg]:size-3.5"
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
                    className="sm:gap-2.5 sm:px-3 sm:py-1.5"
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
                  className="sm:gap-2.5 sm:px-3 sm:py-1.5 sm:[&>svg:last-child]:hidden"
                />
              )
            })}
          </GroupedListSection>
        ))}
      </GroupedList>
    </nav>
  )
}
