import { PROJECTS_MODULES } from '@876/projects/product'

/**
 * Product-surface availability for 876 Projects.
 *
 * The product manifest owns stable module identity; this local catalog
 * tracks whether finer UI/permission surfaces exist today. A navigation or
 * permission surface does not become a commercial module just because it has a
 * key (`.claude/rules/module-settings.md`).
 */
import type { ProjectsSurface } from '@/types/catalog'

export const PROJECTS_SURFACES: readonly ProjectsSurface[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    description: 'The workspace overview.',
    available: true,
  },
  {
    ...PROJECTS_MODULES.projects,
    available: true,
  },
  {
    ...PROJECTS_MODULES.issues,
    available: true,
  },
  {
    key: 'comments',
    label: 'Comments',
    description: 'Discussion on issues.',
    available: true,
  },
  {
    key: 'labels',
    label: 'Labels',
    description: 'Labels shared across the workspace.',
    available: true,
  },
  {
    key: 'members',
    label: 'Members',
    description: 'Who may use 876 Projects in this organization.',
    available: true,
  },
  {
    key: 'teams',
    label: 'Teams',
    description: 'Projects work Teams and their access controls.',
    available: true,
  },
  {
    ...PROJECTS_MODULES.reports,
    available: false,
  },
  {
    ...PROJECTS_MODULES.delivery,
    available: true,
  },
  {
    key: 'releases',
    label: 'Releases',
    description: 'Release units, versions, change entries and release notes.',
    available: true,
  },
  {
    key: 'deployments',
    label: 'Deployments',
    description: 'Where each release is deployed, per environment.',
    available: true,
  },
  {
    key: 'docs',
    label: 'Docs',
    description:
      'Docs maintenance: coverage, obligations, and the software map.',
    available: true,
  },
  {
    key: 'settings',
    label: 'Settings',
    description: 'Workspace configuration.',
    available: true,
  },
] as const
