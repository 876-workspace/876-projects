import type { TopBarBack, TopBarConfigName } from './top-bar-config'

/**
 * The phone top bar a route gets when its page declares nothing (D08). Pure:
 * it reads only the pathname. Pages refine it with `<PageChrome>`; Phases 7
 * and 8 move the rest of Console onto explicit declarations.
 */
export type ResolvedTopBar = {
  config: TopBarConfigName
  /** The parent route that renders UI, or null for a root screen. */
  back: TopBarBack | null
}

/** Routes that only redirect. */
const REDIRECTS = new Set(['/dashboard', '/communications'])

/** Dock tabs and More destinations that list things. */
const ROOT_LISTS = new Set([
  '/users',
  '/orgs',
  '/requests',
  '/apps',
  '/sessions',
  '/audit-log',
  '/features',
  '/communications/calls-sms',
])

/** Dock tabs and More destinations that are dashboards or hubs. */
const ROOT_PAGES = new Set([
  '/',
  '/statistics',
  '/security',
  '/services',
  '/reports',
  '/communications/email',
  '/dev/adaptive',
])

/** Pushed screens that hold no list and no page actions. */
const PUSHED_PAGES = [
  '/settings',
  '/settings/general',
  '/settings/appearance',
  '/settings/notifications',
  '/billing',
  '/storage',
  '/storage/policies',
  '/storage/quotas',
  '/design',
]

/** Last segments that make a form screen. */
const FORM_SEGMENTS = new Set([
  'new',
  'edit',
  'reschedule',
  'reconciliation',
  'preview',
])

/**
 * Record routes. `:id` matches one segment that is not one of the listed
 * static siblings; everything under a record is a tab of it (and still a
 * record), unless it is a form.
 */
const RECORDS: ReadonlyArray<{ pattern: string; except?: readonly string[] }> =
  [
    { pattern: '/users/:id', except: ['new', 'views'] },
    { pattern: '/orgs/:id', except: ['new', 'views'] },
    { pattern: '/apps/:id', except: ['new', 'views'] },
    { pattern: '/sessions/:id', except: ['views'] },
    { pattern: '/features/:id', except: ['new', 'views'] },
    {
      pattern: '/requests/:id',
      except: [
        'all',
        'teams',
        'customers',
        'categories',
        'forms',
        'priorities',
        'views',
        'new',
      ],
    },
    { pattern: '/requests/all/:org/:id' },
    { pattern: '/billing/operations/:id', except: ['reconciliation'] },
    { pattern: '/settings/users/:id', except: ['new', 'roles', 'views'] },
    { pattern: '/settings/users/roles/:id', except: ['new'] },
    { pattern: '/security/api-credentials/:id', except: ['new'] },
    { pattern: '/widgets/:id', except: ['new'] },
    { pattern: '/workspace/:org/crm/requests/:id', except: ['new', 'views'] },
    {
      pattern: '/workspace/:org/billing/subscriptions/:id',
      except: ['new', 'views'],
    },
    { pattern: '/reports/:owner/:key' },
  ]

/** Paths that render no UI of their own, so back skips past them. */
const NO_UI: readonly string[] = [
  '/communications',
  '/dashboard',
  '/workspace',
  '/workspace/:org',
  '/requests/all/:org',
  '/users/:id/addresses/:address',
  '/apps/:id/plans/:plan/pricing/:price',
  '/reports/:owner',
]

/** Parents that are not the path's own parent (survey §3, item 1). */
const PARENT_OVERRIDES: Readonly<Record<string, string>> = {
  '/widgets': '/services',
  '/storage': '/services',
}

/** Names for back targets the path alone cannot spell. */
const LABELS: Readonly<Record<string, string>> = {
  '/': 'Home',
  '/orgs': 'Organizations',
  '/apps': 'Applications',
  '/audit-log': 'Audit log',
  '/requests/all': 'All requests',
  '/billing/operations': 'Billing operations',
  '/security/api-credentials': 'API credentials',
  '/communications/email': 'Email',
}

function segmentsOf(pathname: string): string[] {
  return pathname.split(/[?#]/)[0]!.split('/').filter(Boolean)
}

function matches(
  pattern: string,
  segments: readonly string[],
  except: readonly string[] = []
): boolean {
  const parts = segmentsOf(pattern)
  if (parts.length !== segments.length) return false
  return parts.every((part, index) => {
    const segment = segments[index]!
    if (!part.startsWith(':')) return part === segment
    // The last parameter is the record id; its static siblings are not.
    return index !== parts.length - 1 || !except.includes(segment)
  })
}

function isRecord(segments: readonly string[]): boolean {
  return RECORDS.some(({ pattern, except }) => {
    const length = segmentsOf(pattern).length
    return (
      segments.length >= length &&
      matches(pattern, segments.slice(0, length), except)
    )
  })
}

function rendersUi(segments: readonly string[]): boolean {
  return !NO_UI.some((pattern) => matches(pattern, segments))
}

function pathOf(segments: readonly string[]): string {
  return `/${segments.join('/')}`
}

function labelFor(path: string): string {
  const known = LABELS[path]
  if (known) return known
  const last = decodeURIComponent(segmentsOf(path).at(-1) ?? '')
  const words = last.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The nearest ancestor route that renders UI: one back, always to it. */
export function parentRoute(pathname: string): TopBarBack | null {
  const path = pathOf(segmentsOf(pathname))
  const override = PARENT_OVERRIDES[path]
  if (override) return { href: override, label: labelFor(override) }

  const segments = segmentsOf(pathname)
  if (segments.length === 0) return null
  let parent = segments.slice(0, -1)
  while (parent.length > 0 && !rendersUi(parent)) parent = parent.slice(0, -1)
  const href = pathOf(parent)
  return { href, label: labelFor(href) }
}

/** The configuration and back target for `pathname`. */
export function resolveTopBar(pathname: string): ResolvedTopBar {
  const segments = segmentsOf(pathname)
  const path = pathOf(segments)

  if (REDIRECTS.has(path)) return { config: 'none', back: null }
  if (ROOT_LISTS.has(path)) return { config: 'root-list', back: null }
  if (ROOT_PAGES.has(path)) return { config: 'root-page', back: null }

  const back = parentRoute(path)
  const last = segments.at(-1) ?? ''
  if (FORM_SEGMENTS.has(last)) return { config: 'form', back }
  if (isRecord(segments)) return { config: 'record', back }
  if (last === 'views' || PUSHED_PAGES.includes(path))
    return { config: 'pushed-page', back }
  return { config: 'pushed-list', back }
}
