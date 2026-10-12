import type { WorkKind } from './types'

export type WorkItemIconKey = 'bug' | 'feature' | 'epic' | WorkKind

export type WorkItemIcon = {
  readonly emoji: string
  readonly label: string
  readonly description: string
}

/**
 * Single source of truth for work-item semantic icons. Type-owned entries
 * (bug, feature, epic) win over work-kind entries; anything without a
 * meaningful classification resolves to no icon.
 */
export const WORK_ITEM_ICON_REGISTRY: Record<WorkItemIconKey, WorkItemIcon> = {
  bug: {
    emoji: '🐛',
    label: 'Bug',
    description: 'Existing behavior is broken.',
  },
  feature: {
    emoji: '✨',
    label: 'Feature',
    description: 'New user or system capability.',
  },
  epic: {
    emoji: '🗺️',
    label: 'Epic',
    description: 'Large body of coordinated work.',
  },
  cleanup: {
    emoji: '🧹',
    label: 'Cleanup',
    description: 'Remove obsolete, duplicate, or messy implementation.',
  },
  refactor: {
    emoji: '♻️',
    label: 'Refactor',
    description: 'Restructure internals without changing behavior.',
  },
  documentation: {
    emoji: '📚',
    label: 'Documentation',
    description: 'Documentation or knowledge work.',
  },
  testing: {
    emoji: '🧪',
    label: 'Testing',
    description: 'Tests, coverage, or validation work.',
  },
  performance: {
    emoji: '⚡',
    label: 'Performance',
    description: 'Runtime, query, build, or rendering performance.',
  },
  security: {
    emoji: '🔒',
    label: 'Security',
    description: 'Security hardening, auth, or vulnerability work.',
  },
  infrastructure: {
    emoji: '🏗️',
    label: 'Infrastructure',
    description: 'Hosting, deployment, CI/CD, or platform work.',
  },
  migration: {
    emoji: '🔀',
    label: 'Migration',
    description: 'Schema, data, framework, or system migration.',
  },
  design: {
    emoji: '🎨',
    label: 'Design',
    description: 'UI/UX, visual, or interaction work.',
  },
  investigation: {
    emoji: '🔎',
    label: 'Investigation',
    description: 'Research, debugging, discovery, or audit.',
  },
}

function isWorkItemIconKey(value: string): value is WorkItemIconKey {
  return value in WORK_ITEM_ICON_REGISTRY
}

/**
 * Resolve the display icon for a work item. Structural types own their
 * icon regardless of work kind; tasks fall back to their work kind;
 * anything else (including unknown values) resolves to null so the UI
 * renders no icon rather than a guessed one.
 */
export function resolveWorkItemIcon(input: {
  typeKey?: string | null
  workKind?: WorkKind | string | null
}): WorkItemIcon | null {
  const typeKey = input.typeKey?.trim().toLowerCase()
  if (typeKey === 'bug' || typeKey === 'feature' || typeKey === 'epic')
    return WORK_ITEM_ICON_REGISTRY[typeKey]

  const workKind = input.workKind?.trim().toLowerCase()
  if (workKind && isWorkItemIconKey(workKind))
    return WORK_ITEM_ICON_REGISTRY[workKind]

  return null
}
