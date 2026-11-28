/**
 * Destination icons and tones for 876 Projects (following Console D05).
 *
 * Solid destination icon tiles are used ONLY in the Settings index, settings
 * sub-navigation, and the phone account sheet. Main navigation (desktop
 * sidebar, phone More sheet, bottom dock, and phone search) uses neutral line
 * icons in fg-muted.
 *
 * Unlisted keys keep their fallback icon and take slate.
 */

/** The seven fixed app tones (Console D06). */
export type Tone =
  'blue' | 'violet' | 'pink' | 'green' | 'amber' | 'teal' | 'slate'

export type Destination = {
  /** A `NAV_ICONS` key. */
  icon: string
  tone: Tone
}

export const DESTINATIONS = {
  // Projects root navigation
  dashboard: { icon: 'dashboard', tone: 'slate' },
  home: { icon: 'dashboard', tone: 'slate' },
  'my-work': { icon: 'my-work', tone: 'green' },
  review: { icon: 'reports', tone: 'amber' },
  time: { icon: 'time', tone: 'teal' },
  customers: { icon: 'members', tone: 'teal' },
  'delivery-library': { icon: 'delivery', tone: 'violet' },
  projects: { icon: 'projects', tone: 'violet' },
  docs: { icon: 'forms', tone: 'teal' },
  initiatives: { icon: 'initiatives', tone: 'pink' },
  goals: { icon: 'goals', tone: 'blue' },
  cycles: { icon: 'cycles', tone: 'amber' },
  calendar: { icon: 'calendar', tone: 'pink' },
  agents: { icon: 'delivery', tone: 'violet' },
  fleet: { icon: 'delivery', tone: 'blue' },
  delivery: { icon: 'delivery', tone: 'violet' },
  issues: { icon: 'issues', tone: 'amber' },
  board: { icon: 'board', tone: 'teal' },
  inbox: { icon: 'issues', tone: 'pink' },
  reports: { icon: 'reports', tone: 'green' },
  labels: { icon: 'labels', tone: 'pink' },
  members: { icon: 'members', tone: 'blue' },
  settings: { icon: 'settings', tone: 'slate' },
  triage: { icon: 'triage', tone: 'pink' },
  notifications: { icon: 'notifications', tone: 'pink' },

  // Settings navigation icon keys (src/app/(app)/settings/_lib/settings-nav.ts)
  access: { icon: 'access', tone: 'amber' },
  automation: { icon: 'automation', tone: 'violet' },
  categories: { icon: 'categories', tone: 'teal' },
  documents: { icon: 'documents', tone: 'blue' },
  email: { icon: 'email', tone: 'pink' },
  integrations: { icon: 'integrations', tone: 'blue' },
  preferences: { icon: 'preferences', tone: 'slate' },
  priorities: { icon: 'priorities', tone: 'amber' },
  statuses: { icon: 'statuses', tone: 'teal' },
  teams: { icon: 'teams', tone: 'green' },
  templates: { icon: 'templates', tone: 'violet' },

  // Account sheet rows
  organization: { icon: 'teams', tone: 'violet' },
  install: { icon: 'install', tone: 'blue' },
  apps: { icon: 'apps', tone: 'teal' },
  sessions: { icon: 'access', tone: 'slate' },
} as const satisfies Record<string, Destination>

export type DestinationKey = keyof typeof DESTINATIONS

const FALLBACK_TONE: Tone = 'slate'

/**
 * Resolves the icon key and solid tone for a destination. An unlisted key
 * keeps `fallbackIcon` and defaults to slate.
 */
export function destinationFor(
  key: string,
  fallbackIcon = 'settings'
): Destination {
  return (
    (DESTINATIONS as Record<string, Destination>)[key] ?? {
      icon: fallbackIcon,
      tone: FALLBACK_TONE,
    }
  )
}

export function hasDestination(key: string): boolean {
  return Object.hasOwn(DESTINATIONS, key)
}
