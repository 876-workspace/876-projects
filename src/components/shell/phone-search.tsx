'use client'

import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'

import { PlusIcon, SearchIcon } from '@/components/ui/icons'
import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import type { CreateAction } from '@/lib/auth/create-actions'
import { issuesClient } from '@/lib/client'
import { openQuickCreateIssue } from '@/lib/quick-create'

import { NavIcon } from './nav-icons.js'

export type PhoneSearchEntry = {
  key: string
  title: string
  href?: string
  icon: string
  keywords?: string[]
  onSelect?: () => void
}

export type PhoneSearchGroup = {
  key: string
  label: string
  entries: PhoneSearchEntry[]
}

function prettyGroupLabel(key: string): string {
  return key
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/**
 * Builds the reachable destination groups for PhoneSearch, each href once.
 * Entries are pre-filtered on the server by permission and module entitlement,
 * so search cannot reveal any destination the sidebar or dock would hide.
 */
export function buildPhoneSearchGroups({
  navigation,
  settingsEntries = [],
  triageEnabled = false,
  createActions = [],
  quickCreateEnabled = false,
}: {
  navigation: readonly NavGroupDefinition[]
  settingsEntries?: readonly {
    label: string
    href: string
    icon: string
    keywords?: string[]
  }[]
  triageEnabled?: boolean
  createActions?: readonly CreateAction[]
  quickCreateEnabled?: boolean
}): PhoneSearchGroup[] {
  const seen = new Set<string>()
  const groups: PhoneSearchGroup[] = []

  for (const group of navigation) {
    const entries: PhoneSearchEntry[] = []
    for (const entry of group.entries) {
      if (entry.href === '#' || seen.has(entry.href)) continue
      seen.add(entry.href)
      entries.push({
        key: entry.key,
        title: entry.title,
        href: entry.href,
        icon: entry.icon,
      })
    }
    if (entries.length > 0) {
      groups.push({
        key: group.key,
        label: group.label ?? prettyGroupLabel(group.key),
        entries,
      })
    }
  }

  const inboxExtras: PhoneSearchEntry[] = []
  if (triageEnabled && !seen.has('/triage')) {
    seen.add('/triage')
    inboxExtras.push({
      key: 'triage',
      title: 'Triage',
      href: '/triage',
      icon: 'triage',
    })
  }
  if (!seen.has('/notifications')) {
    seen.add('/notifications')
    inboxExtras.push({
      key: 'notifications',
      title: 'Notifications',
      href: '/notifications',
      icon: 'notifications',
    })
  }
  if (inboxExtras.length > 0) {
    groups.push({
      key: 'activity',
      label: 'Activity',
      entries: inboxExtras,
    })
  }

  const settings: PhoneSearchEntry[] = []
  for (const item of settingsEntries) {
    if (!item.href || seen.has(item.href)) continue
    seen.add(item.href)
    settings.push({
      key: `settings:${item.href}`,
      title: item.label,
      href: item.href,
      icon: item.icon,
      keywords: item.keywords,
    })
  }
  if (settings.length > 0) {
    groups.push({
      key: 'settings-pages',
      label: 'Settings',
      entries: settings,
    })
  }

  const actions: PhoneSearchEntry[] = createActions.map((action) => ({
    key: `action:${action.href}`,
    title: `New ${action.label.toLowerCase()}`,
    href: action.href,
    icon: action.href === '/projects/new' ? 'projects' : 'issues',
    keywords: ['create', 'add', 'new', action.label.toLowerCase()],
  }))
  if (quickCreateEnabled) {
    actions.push({
      key: 'action:quick-create-issue',
      title: 'New issue quickly',
      icon: 'issues',
      keywords: ['create', 'add', 'new', 'issue', 'quick'],
      onSelect: () => openQuickCreateIssue(),
    })
  }
  if (actions.length > 0) {
    groups.push({
      key: 'actions',
      label: 'Actions',
      entries: actions,
    })
  }

  return groups
}

function matchesQuery(
  entry: PhoneSearchEntry,
  groupLabel: string,
  query: string
): boolean {
  const haystack = [
    entry.title,
    groupLabel,
    entry.href ?? '',
    ...(entry.keywords ?? []),
  ]
    .join(' ')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word))
}

/**
 * The separate round Search button beside the phone dock (Console D05).
 * Lists every reachable destination in plain sidebar-style 48px rows with
 * neutral line icons in `fg-muted` (matching commit 619302f7f), plus quick
 * create actions and live issue matches when typing.
 */
export function PhoneSearch({
  navigation,
  settingsEntries = [],
  triageEnabled = false,
  createActions = [],
  quickCreateEnabled = false,
}: {
  navigation: readonly NavGroupDefinition[]
  settingsEntries?: readonly {
    label: string
    href: string
    icon: string
    keywords?: string[]
  }[]
  triageEnabled?: boolean
  createActions?: readonly CreateAction[]
  quickCreateEnabled?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [remoteResult, setRemoteResult] = useState<{
    query: string
    entries: PhoneSearchEntry[]
  }>({ query: '', entries: [] })
  const inputRef = useRef<HTMLInputElement>(null)

  const baseGroups = useMemo(
    () =>
      buildPhoneSearchGroups({
        navigation,
        settingsEntries,
        triageEnabled,
        createActions,
        quickCreateEnabled,
      }),
    [
      navigation,
      settingsEntries,
      triageEnabled,
      createActions,
      quickCreateEnabled,
    ]
  )

  const trimmedQuery = query.trim()

  useEffect(() => {
    if (!open || trimmedQuery.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      issuesClient
        .search({ q: trimmedQuery }, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return
          setRemoteResult({
            query: trimmedQuery,
            entries: (result.data?.results ?? []).slice(0, 8).map((issue) => ({
              key: `issue:${issue.identifier}`,
              title: `${issue.identifier} ${issue.title}`,
              href: `/issues/${encodeURIComponent(issue.identifier)}`,
              icon: 'issues',
            })),
          })
        })
        .catch(() => {
          // Live issue search is advisory; navigation search keeps working.
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, trimmedQuery])

  const remoteIssues = useMemo(
    () =>
      open && trimmedQuery.length >= 2 && remoteResult.query === trimmedQuery
        ? remoteResult.entries
        : [],
    [open, trimmedQuery, remoteResult]
  )

  const filteredGroups = useMemo(() => {
    const matched = baseGroups
      .map((group) => ({
        ...group,
        entries:
          trimmedQuery === ''
            ? group.entries
            : group.entries.filter((entry) =>
                matchesQuery(entry, group.label, trimmedQuery)
              ),
      }))
      .filter((group) => group.entries.length > 0)

    if (remoteIssues.length > 0) {
      matched.push({
        key: 'issues-search',
        label: 'Issues',
        entries: remoteIssues,
      })
    }
    return matched
  }, [baseGroups, trimmedQuery, remoteIssues])

  function handleSelect(entry: PhoneSearchEntry) {
    setOpen(false)
    setQuery('')
    if (entry.onSelect) {
      entry.onSelect()
      return
    }
    if (entry.href) {
      router.push(entry.href)
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Search"
        onClick={() => setOpen(true)}
        className="projects-dock-search focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <SearchIcon aria-hidden="true" className="size-6" />
      </button>

      <ProjectsDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            setQuery('')
          }
        }}
      >
        <ProjectsDialogContent
          showCloseButton={false}
          aria-label="Search Projects"
          className="top-[10%] max-h-[75dvh] translate-y-0 gap-0 overflow-hidden p-0"
        >
          <ProjectsDialogTitle className="sr-only">
            Search Projects
          </ProjectsDialogTitle>
          <ProjectsDialogDescription className="sr-only">
            Go to a page or issue in Projects
          </ProjectsDialogDescription>

          <div className="border-line flex items-center gap-2.5 border-b px-4">
            <SearchIcon
              aria-hidden="true"
              className="text-fg-muted size-5 shrink-0"
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search Projects"
              aria-label="Search Projects"
              autoFocus
              className="text-fg placeholder:text-fg-muted text-body h-13 w-full bg-transparent outline-none"
            />
          </div>

          <div
            data-slot="phone-search-results"
            className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
          >
            {filteredGroups.length === 0 ? (
              <p className="text-small text-fg-muted py-8 text-center">
                No pages found.
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {filteredGroups.map((group) => (
                  <section
                    key={group.key}
                    aria-label={group.label}
                    className="flex flex-col gap-0.5"
                  >
                    <h2 className="text-small text-fg-muted px-3 pb-1 font-medium">
                      {group.label}
                    </h2>
                    {group.entries.map((entry) => (
                      <button
                        key={`${group.key}:${entry.key}`}
                        type="button"
                        onClick={() => handleSelect(entry)}
                        className="projects-nav-item h-12 gap-3 px-3 text-left [&_svg]:size-5"
                      >
                        {entry.key.startsWith('action:') ? (
                          <PlusIcon
                            aria-hidden="true"
                            className="text-fg-muted size-5 shrink-0"
                          />
                        ) : (
                          <NavIcon
                            icon={entry.icon}
                            className="text-fg-muted size-5 shrink-0"
                          />
                        )}
                        <span className="min-w-0 flex-1 truncate text-[15px]">
                          {entry.title}
                        </span>
                      </button>
                    ))}
                  </section>
                ))}
              </div>
            )}
          </div>
        </ProjectsDialogContent>
      </ProjectsDialog>
    </>
  )
}
