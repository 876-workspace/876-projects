export type SettingsNavIconKey = string

export type SettingsNavRequirement = {
  module?: string
  permission?: string
}

export type SettingsNavItem = {
  label: string
  /** Icon keys remain serializable across the RSC boundary. */
  icon: SettingsNavIconKey
  availability: 'available' | 'planned'
  href?: string
  /** Search aliases. Plain strings so the item stays serializable. */
  keywords?: string[]
  /**
   * The destination page guard, mirrored so the navigation shows only what
   * the viewer may open. Must equal the destination's requireAppAccess /
   * requireAppPermission requirement (see settings-nav-binding.test.ts).
   * Items without requirements (planned entries, unguarded stubs) stay visible.
   */
  requires?: SettingsNavRequirement
}

export type SettingsNavGroup = { label: string; items: SettingsNavItem[] }

export const SETTINGS_GROUPS: SettingsNavGroup[] = [
  {
    label: 'Personal',
    items: [
      {
        label: 'Start page',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/start-page',
        keywords: ['home', 'sign-in', 'default landing page'],
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Color theme',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/theme',
        keywords: ['appearance', 'light', 'dark', 'accent'],
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Notifications',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/notifications',
        keywords: ['inbox', 'alerts', 'mentions'],
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Appearance',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/appearance',
        keywords: ['font size', 'text size', 'accessibility'],
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Keyboard and comments',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/interaction',
        keywords: ['shortcuts', 'enter', 'comments', 'links', 'caret'],
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Agents',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/personal-agents',
        keywords: ['ai', 'models', 'features', 'usage'],
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Calendar and locale',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/calendar',
        keywords: ['week start', 'language', 'date format', 'time zone'],
        requires: { module: 'calendar', permission: 'projects.view' },
      },
    ],
  },
  {
    label: 'Workspace',
    items: [
      {
        label: 'Workspace identity',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/workspace-identity',
        keywords: ['branding', 'name', 'icon', 'url'],
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Public sharing',
        icon: 'access',
        availability: 'available',
        href: '/settings/public-sharing',
        keywords: ['publishing', 'privacy', 'changelog', 'feeds'],
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Data exports',
        icon: 'access',
        availability: 'available',
        href: '/settings/exports',
        keywords: ['export', 'download', 'csv', 'privacy'],
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Dependency order',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/dependency-order',
        keywords: ['dependencies', 'predecessor', 'blocked', 'status'],
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'GitHub issue tracking',
        icon: 'integrations',
        availability: 'available',
        href: '/settings/github',
        requires: { module: 'integrations', permission: 'projects.view' },
      },
      {
        label: 'Labels',
        icon: 'categories',
        availability: 'available',
        href: '/settings/labels',
        keywords: ['tags', 'labels', 'issue categories'],
        requires: { module: 'issues', permission: 'labels.view' },
        },
        {
        label: 'Announcements',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/announcements',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Work item types',
        icon: 'categories',
        availability: 'available',
        href: '/settings/work-item-types',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Workflow states',
        icon: 'statuses',
        availability: 'available',
        href: '/settings/workflow-states',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Workflows',
        icon: 'statuses',
        availability: 'available',
        href: '/settings/workflows',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Custom fields',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/custom-fields',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Goal fields',
        icon: 'priorities',
        availability: 'available',
        href: '/settings/goal-fields',
        requires: { module: 'goals', permission: 'settings.edit' },
      },
      {
        label: 'Project fields',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/project-fields',
        requires: { module: 'projects', permission: 'settings.edit' },
      },
      {
        label: 'Layouts',
        icon: 'templates',
        availability: 'available',
        href: '/settings/layouts',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Custom modules',
        icon: 'categories',
        availability: 'available',
        href: '/settings/custom-modules',
        requires: { module: 'custom-data', permission: 'settings.view' },
      },
      {
        label: 'Dashboard',
        icon: 'templates',
        availability: 'available',
        href: '/settings/dashboard',
        requires: { permission: 'settings.edit' },
      },
      {
        label: 'Templates',
        icon: 'templates',
        availability: 'available',
        href: '/settings/templates',
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Teams',
        icon: 'teams',
        availability: 'available',
        href: '/settings/teams',
        requires: { permission: 'projects.view' },
      },
      {
        label: 'Docs Teamspaces',
        icon: 'documents',
        availability: 'available',
        href: '/settings/docs-teamspaces',
        requires: { permission: 'projects.view' },
      },
      {
        label: 'Documentation',
        icon: 'documents',
        availability: 'available',
        href: '/settings/documentation',
        requires: { module: 'documentation', permission: 'settings.view' },
      },
      {
        label: 'Categories',
        icon: 'categories',
        availability: 'planned',
      },
    ],
  },
  {
    label: 'Requests',
    items: [
      {
        label: 'Priorities',
        icon: 'priorities',
        availability: 'planned',
      },
      {
        label: 'Statuses',
        icon: 'statuses',
        availability: 'planned',
      },
      {
        label: 'Automation rules',
        icon: 'automation',
        availability: 'available',
        href: '/settings/automation',
        requires: { module: 'automation', permission: 'settings.edit' },
      },
      {
        label: 'Issue intake forms',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/issue-intake',
        requires: { module: 'issues', permission: 'settings.edit' },
      },
      {
        label: 'Email intake',
        icon: 'email',
        availability: 'planned',
      },
    ],
  },
  {
    label: 'Organization',
    items: [
      {
        label: 'Modules',
        icon: 'categories',
        availability: 'available',
        href: '/settings/modules',
        requires: { permission: 'settings.view' },
      },
      {
        label: 'Agents & planning',
        icon: 'categories',
        availability: 'available',
        href: '/settings/agents',
        keywords: ['ai', 'plans', 'briefs', 'models', 'budget'],
        requires: { module: 'projects', permission: 'settings.view' },
      },
      {
        label: 'Shared rules',
        icon: 'categories',
        availability: 'available',
        href: '/settings/shared-rules',
        keywords: ['guidance', 'rules', 'skills', 'standards'],
        requires: { module: 'projects', permission: 'settings.view' },
      },
      {
        label: 'Users',
        icon: 'members',
        availability: 'available',
        href: '/settings/users',
      },
      {
        label: 'Capacity',
        icon: 'members',
        availability: 'available',
        href: '/settings/capacity',
        requires: { module: 'projects', permission: 'projects.edit' },
      },
      {
        label: 'Preferences',
        icon: 'preferences',
        availability: 'planned',
      },
    ],
  },
  {
    label: 'Platform',
    items: [
      {
        label: 'Integrations',
        icon: 'integrations',
        availability: 'available',
        href: '/settings/integrations',
        requires: { module: 'integrations', permission: 'projects.view' },
      },
      {
        label: 'GitHub integration',
        icon: 'integrations',
        availability: 'available',
        href: '/settings/integrations/github',
        requires: { module: 'integrations', permission: 'projects.view' },
      },
      {
        label: 'Runs',
        icon: 'automation',
        availability: 'available',
        href: '/settings/delivery',
        requires: { module: 'delivery', permission: 'delivery.view' },
      },
      {
        label: 'Webhooks',
        icon: 'automation',
        availability: 'available',
        href: '/settings/webhooks',
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Imports',
        icon: 'documents',
        availability: 'available',
        href: '/settings/imports',
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        label: 'Health',
        icon: 'access',
        availability: 'available',
        href: '/settings/health',
        requires: { module: 'projects', permission: 'projects.edit' },
      },
    ],
  },
]
