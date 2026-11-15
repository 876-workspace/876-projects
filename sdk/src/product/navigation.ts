import type { ProductNavigationGroup } from '../types/product.js'

/** Plain product navigation shared by the web app and hosted integrations. */
export const PROJECTS_NAVIGATION: readonly ProductNavigationGroup[] = [
  {
    key: 'work',
    entries: [
      {
        key: 'dashboard',
        title: 'Home',
        href: '/',
        icon: 'dashboard',
        colorClassName: 'text-blue-500 dark:text-blue-400',
        requires: { permission: 'dashboard.view' },
      },
      {
        key: 'my-work',
        title: 'My Work',
        href: '/my-work',
        icon: 'my-work',
        colorClassName: 'text-emerald-500 dark:text-emerald-400',
        requires: {
          anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
        },
      },
      {
        key: 'time',
        title: 'Time',
        href: '/time',
        icon: 'time',
        colorClassName: 'text-lime-500 dark:text-lime-400',
        requires: { module: 'time-tracking', permission: 'projects.view' },
      },
    ],
  },
  {
    key: 'plan',
    entries: [
      {
        key: 'projects',
        title: 'Projects',
        href: '/projects',
        icon: 'projects',
        colorClassName: 'text-purple-500 dark:text-purple-400',
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        key: 'docs',
        title: 'Docs',
        href: '/docs',
        icon: 'forms',
        colorClassName: 'text-teal-500 dark:text-teal-400',
        requires: { module: 'documentation', permission: 'projects.view' },
      },
      {
        key: 'initiatives',
        title: 'Initiatives',
        href: '/initiatives',
        icon: 'initiatives',
        colorClassName: 'text-pink-500 dark:text-pink-400',
        requires: { module: 'projects', permission: 'projects.view' },
      },
      {
        key: 'goals',
        title: 'Goals',
        href: '/goals',
        icon: 'goals',
        colorClassName: 'text-cyan-500 dark:text-cyan-400',
        requires: { module: 'goals', permission: 'projects.view' },
      },
      {
        key: 'cycles',
        title: 'Cycles',
        href: '/cycles',
        icon: 'cycles',
        colorClassName: 'text-orange-500 dark:text-orange-400',
        requires: { module: 'cycles', permission: 'projects.view' },
      },
      {
        key: 'calendar',
        title: 'Calendar',
        href: '/calendar',
        icon: 'calendar',
        colorClassName: 'text-fuchsia-500 dark:text-fuchsia-400',
        requires: { module: 'calendar', permission: 'projects.view' },
      },
    ],
  },
  {
    key: 'track',
    entries: [
      {
        key: 'agents',
        title: 'Agents',
        href: '/agents',
        icon: 'delivery',
        colorClassName: 'text-indigo-500 dark:text-indigo-400',
        requires: {
          module: 'delivery',
          permission: 'delivery.view',
          feature: 'projects-agents',
        },
      },
      {
        key: 'fleet',
        title: 'Fleet',
        href: '/fleet',
        icon: 'delivery',
        colorClassName: 'text-indigo-500 dark:text-indigo-400',
        requires: {
          module: 'delivery',
          permission: 'delivery.view',
          feature: 'projects-agents',
        },
      },
      {
        key: 'delivery',
        title: 'Runs',
        href: '/runs',
        icon: 'delivery',
        colorClassName: 'text-indigo-500 dark:text-indigo-400',
        requires: { module: 'delivery', permission: 'delivery.view' },
      },
      {
        key: 'issues',
        title: 'Issues',
        href: '/issues',
        icon: 'issues',
        colorClassName: 'text-amber-500 dark:text-amber-400',
        requires: { module: 'issues', permission: 'issues.view' },
      },
      {
        key: 'board',
        title: 'Board',
        href: '/board',
        icon: 'board',
        colorClassName: 'text-teal-500 dark:text-teal-400',
        requires: { module: 'issues', permission: 'issues.view' },
      },
      {
        key: 'inbox',
        title: 'Inbox',
        href: '/inbox',
        icon: 'issues',
        colorClassName: 'text-amber-500 dark:text-amber-400',
        requires: { module: 'issues', permission: 'issues.view' },
      },
    ],
  },
  {
    key: 'insights',
    entries: [
      {
        key: 'reports',
        title: 'Reports',
        href: '/reports',
        icon: 'reports',
        colorClassName: 'text-violet-500 dark:text-violet-400',
        requires: { module: 'reports', permission: 'projects.view' },
      },
    ],
  },
  {
    key: 'configuration',
    entries: [
      {
        key: 'labels',
        title: 'Labels',
        href: '/labels',
        icon: 'labels',
        colorClassName: 'text-rose-500 dark:text-rose-400',
        requires: { module: 'issues', permission: 'labels.view' },
      },
      {
        key: 'members',
        title: 'Members',
        href: '/settings/users',
        icon: 'members',
        colorClassName: 'text-indigo-500 dark:text-indigo-400',
        requires: { permission: 'members.view' },
      },
    ],
  },
  {
    key: 'settings',
    entries: [
      {
        key: 'settings',
        title: 'Settings',
        href: '/settings',
        icon: 'settings',
        colorClassName: 'text-slate-500 dark:text-slate-400',
        requires: { permission: 'settings.view' },
      },
    ],
  },
]
