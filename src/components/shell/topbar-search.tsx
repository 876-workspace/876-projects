'use client'

import { useRouter } from 'next/navigation'

import { ProjectsCommandMenu } from '@/design-system/overlays/projects-command-menu'
import { issuesClient } from '@/lib/client'
import type { ProjectsCommandItem } from '@/design-system/overlays/projects-command-menu'
import {
  navigationShortcut,
  shortcutLabel,
} from '@/features/projects/shortcuts/registry'
import { openQuickCreateIssue } from '@/lib/quick-create'
import type { CreateAction } from '@/lib/auth/create-actions'

async function searchIssueItems(
  query: string,
  signal: AbortSignal
): Promise<ProjectsCommandItem[]> {
  const result = await issuesClient.search({ q: query }, signal)
  return (result.data?.results ?? []).slice(0, 8).map((issue) => ({
    group: 'Issues',
    title: `${issue.identifier} ${issue.title}`,
    href: `/issues/${encodeURIComponent(issue.identifier)}`,
  }))
}

export function TopbarSearch({
  navigation,
  quickActions,
  quickCreateEnabled = false,
}: {
  navigation: Array<{ title: string; href: string }>
  quickActions: CreateAction[]
  quickCreateEnabled?: boolean
}) {
  const router = useRouter()
  const items = [
    ...navigation.map((item) => ({
      group: 'Navigation',
      title: item.title,
      href: item.href,
      shortcut: navigationShortcut(item.href),
      keywords: [item.title.toLowerCase()],
    })),
    ...quickActions.map((action) => ({
      group: 'Actions',
      title: `New ${action.label.toLowerCase()}`,
      href: action.href,
      keywords: ['create', 'add', 'new', action.label.toLowerCase()],
    })),
    ...(quickCreateEnabled
      ? [
          {
            group: 'Actions',
            title: 'New issue quickly',
            shortcut: shortcutLabel('create-issue'),
            onSelect: () => openQuickCreateIssue(),
            keywords: ['create', 'add', 'new', 'issue', 'quick'],
          },
        ]
      : []),
  ]

  return (
    <ProjectsCommandMenu
      items={items}
      onNavigate={(href) => router.push(href)}
      onSearch={searchIssueItems}
    />
  )
}
