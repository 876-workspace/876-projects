import { WORK_KINDS, type WorkKind } from './types.js'

export type WorkItemIconKey = 'bug' | 'feature' | 'task' | 'subtask' | 'custom' | WorkKind

export type WorkItemIcon = {
  readonly key: WorkItemIconKey
  readonly label: string
  readonly description: string
}

/**
 * Single source of truth for work-item semantic icons. Type-owned entries
 * (bug, feature) win over work-kind entries, and tasks fall back to their type.
 */
export const WORK_ITEM_ICON_REGISTRY: Record<WorkItemIconKey, WorkItemIcon> = {
  bug: {
    key: 'bug',
    label: 'Bug',
    description: 'Existing behavior is broken.',
  },
  feature: {
    key: 'feature',
    label: 'Feature',
    description: 'New user or system capability.',
  },
  task: { key: 'task', label: 'Task', description: 'An actionable work item.' },
  subtask: { key: 'subtask', label: 'Subtask', description: 'A work item beneath another issue.' },
  custom: { key: 'custom', label: 'Custom issue type', description: 'An organization-defined issue type.' },
  cleanup: {
    key: 'cleanup',
    label: 'Cleanup',
    description: 'Remove obsolete, duplicate, or messy implementation.',
  },
  refactor: {
    key: 'refactor',
    label: 'Refactor',
    description: 'Restructure internals without changing behavior.',
  },
  documentation: {
    key: 'documentation',
    label: 'Documentation',
    description: 'Documentation or knowledge work.',
  },
  testing: {
    key: 'testing',
    label: 'Testing',
    description: 'Tests, coverage, or validation work.',
  },
  performance: {
    key: 'performance',
    label: 'Performance',
    description: 'Runtime, query, build, or rendering performance.',
  },
  security: {
    key: 'security',
    label: 'Security',
    description: 'Security hardening, auth, or vulnerability work.',
  },
  infrastructure: {
    key: 'infrastructure',
    label: 'Infrastructure',
    description: 'Hosting, deployment, CI/CD, or platform work.',
  },
  migration: {
    key: 'migration',
    label: 'Migration',
    description: 'Schema, data, framework, or system migration.',
  },
  design: {
    key: 'design',
    label: 'Design',
    description: 'UI/UX, visual, or interaction work.',
  },
  investigation: {
    key: 'investigation',
    label: 'Investigation',
    description: 'Research, debugging, discovery, or audit.',
  },
}

/**
 * Resolve the display icon for a work item. Structural types own their
 * icon regardless of work kind; tasks fall back to their work kind;
 * unclassified Tasks keep their type glyph. Explicitly named custom types
 * use a neutral glyph with their actual name.
 */
export function resolveWorkItemIcon(input: {
  typeKey?: string | null
  typeName?: string | null
  workKind?: WorkKind | string | null
}): WorkItemIcon | null {
  const typeKey = input.typeKey?.trim().toLowerCase()
  if (typeKey === 'bug' || typeKey === 'feature')
    return WORK_ITEM_ICON_REGISTRY[typeKey]

  const normalizedWorkKind = input.workKind?.trim().toLowerCase()
  const workKind = WORK_KINDS.find((kind) => kind === normalizedWorkKind)
  if (workKind) return WORK_ITEM_ICON_REGISTRY[workKind]
  if (typeKey === 'task' || typeKey === 'subtask')
    return WORK_ITEM_ICON_REGISTRY[typeKey]
  const name = input.typeName?.trim()
  if (typeKey && name) return { ...WORK_ITEM_ICON_REGISTRY.custom, label: name }

  return null
}
