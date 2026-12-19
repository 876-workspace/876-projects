import type { ResolvedTopBar } from './resolve-top-bar'
import type { TopBarBack } from './top-bar-config'

/**
 * Projects' phone top bars (plan `projects-adaptive-layer`, D08), from
 * `plans/projects-adaptive-layer/research/phone-top-bar-survey.md`. Console's
 * `resolve-top-bar.ts` holds Console's routes; this file holds Projects' and
 * follows the same rules, so the copied file stays a clean copy (D03). The
 * shell passes the result to `PhoneTopBar` as its `defaults`; pages refine it
 * with `<PageChrome>`.
 */

/** Routes that only redirect. */
const REDIRECTS = new Set<string>([])

/**
 * Dock tabs, More destinations and other top-level screens that list things.
 * Home is one too: its top bar carries the shell's create action, which
 * replaced the floating global add.
 */
const ROOT_LISTS = new Set([
  '/',
  '/my-work',
  '/review',
  '/time',
  '/projects',
  '/docs',
  '/initiatives',
  '/goals',
  '/cycles',
  '/calendar',
  '/agents',
  '/fleet',
  '/runs',
  '/issues',
  '/board',
  '/inbox',
  '/dashboards',
  '/reports',
  '/labels',
  '/triage',
  '/notifications',
  '/activity',
  '/project-updates',
  '/glossary',
  '/x/customers',
  '/x/delivery-library',
])

/** Top-level lists whose path holds a key: custom modules. */
const ROOT_LIST_PATTERNS = ['/m/:module']

/** Top-level screens that are pages, not lists. */
const ROOT_PAGES = new Set(['/dev/adaptive'])

/** Pushed screens that hold no list and no page actions. */
const PUSHED_PAGES = [
  '/settings',
  '/settings/appearance',
  '/settings/theme',
  '/settings/interaction',
  '/settings/notifications',
  '/settings/start-page',
  '/settings/dashboard',
  '/settings/calendar',
  '/settings/health',
  '/settings/dependency-order',
  '/settings/public-sharing',
  '/settings/workspace-identity',
  '/settings/delivery',
  '/settings/goals',
  '/settings/issue-intake',
  '/settings/exports',
  '/install',
  '/design',
]

/** Last segments that make a form screen. */
const FORM_SEGMENTS = new Set([
  'new',
  'edit',
  'clone',
  'promote',
  'save-as-template',
  'from-template',
  'intake-form',
])

/**
 * Record routes. `:id` matches one segment that is not one of the listed
 * static siblings; everything under a record is a tab of it (and still a
 * record), unless it is a form.
 */
const RECORDS: ReadonlyArray<{ pattern: string; except?: readonly string[] }> =
  [
    { pattern: '/issues/:id', except: ['new', 'drafts'] },
    { pattern: '/goals/:id', except: ['new'] },
    { pattern: '/initiatives/:id', except: ['new'] },
    { pattern: '/cycles/:id', except: ['new'] },
    { pattern: '/labels/:id', except: ['new'] },
    { pattern: '/dashboards/:id' },
    { pattern: '/project-updates/:id' },
    { pattern: '/calendar/events/:id', except: ['new'] },
    { pattern: '/teams/:id' },
    { pattern: '/task-lists/:id', except: ['new'] },
    { pattern: '/m/:module/:id', except: ['new', 'reports'] },
    { pattern: '/reports/runs/:id' },
    {
      pattern: '/runs/:id',
      except: ['ai-catalog', 'briefs', 'corrections', 'executions'],
    },
    { pattern: '/runs/briefs/:id' },
    { pattern: '/runs/corrections/:id' },
    { pattern: '/runs/executions/:id' },
    { pattern: '/runs/ai-catalog/developers/:id' },
    { pattern: '/runs/ai-catalog/families/:id' },
    { pattern: '/runs/ai-catalog/harnesses/:id' },
    { pattern: '/runs/ai-catalog/models/:id' },
    { pattern: '/runs/ai-catalog/providers/:id' },
    { pattern: '/runs/ai-catalog/routes/:id' },
    { pattern: '/projects/:id', except: ['new'] },
    { pattern: '/settings/automation/:id', except: ['new'] },
    { pattern: '/settings/custom-modules/:id', except: ['new'] },
    { pattern: '/settings/docs-teamspaces/:id' },
    { pattern: '/settings/imports/:id' },
    { pattern: '/settings/teams/:id' },
    { pattern: '/settings/templates/:id' },
    { pattern: '/settings/users/:id' },
    { pattern: '/settings/webhooks/:id', except: ['new'] },
    { pattern: '/settings/workflows/:id' },
  ]

/** Paths that render no UI of their own, so back skips past them. */
const NO_UI: readonly string[] = [
  '/calendar/events',
  '/forms',
  '/forms/custom',
  '/intake',
  '/m',
  '/x',
  '/teams',
  '/task-lists',
  '/runs/briefs',
  '/runs/corrections',
  '/runs/executions',
  '/runs/ai-catalog/developers',
  '/runs/ai-catalog/families',
  '/runs/ai-catalog/models',
  '/runs/ai-catalog/routes',
  '/projects/:id/x',
  '/projects/:id/m',
  '/projects/:id/change-tours',
  '/projects/:id/releases/units',
  '/projects/:id/finance/billing',
  '/projects/:id/finance/budgets',
  '/projects/:id/finance/budgets/:id',
  '/projects/:id/finance/rates',
  '/projects/:id/finance/rates/:id',
  '/projects/:id/docs/products',
  '/projects/:id/docs/sets',
  '/projects/:id/docs/revisions',
  '/projects/:id/docs/maintain/entities',
  '/projects/:id/docs/maintain/pages',
  '/settings/capacity/:id',
  '/settings/layouts/:id',
]

/** Parents that are not the path's own parent. */
const PARENT_OVERRIDES: Readonly<Record<string, string>> = {
  '/install': '/',
  '/workspaces/new': '/',
  '/teams/:id/cycles': '/cycles',
}

/** Names for back targets the path alone cannot spell. */
const LABELS: Readonly<Record<string, string>> = {
  '/': 'Home',
  '/my-work': 'My work',
  '/runs': 'Runs',
  '/runs/ai-catalog': 'AI catalog',
  '/project-updates': 'Project updates',
  '/x/customers': 'Customers',
  '/x/delivery-library': 'Delivery library',
  '/settings/users': 'Members',
  '/settings/custom-modules': 'Custom modules',
  '/settings/custom-fields': 'Custom fields',
  '/settings/work-item-types': 'Work item types',
  '/settings/workflow-states': 'Workflow states',
  '/settings/docs-teamspaces': 'Docs teamspaces',
  '/settings/integrations/github': 'GitHub',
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

function overrideFor(segments: readonly string[]): string | undefined {
  const key = Object.keys(PARENT_OVERRIDES).find((pattern) =>
    matches(pattern, segments)
  )
  return key ? PARENT_OVERRIDES[key] : undefined
}

function labelFor(path: string): string {
  const known = LABELS[path]
  if (known) return known
  const last = decodeURIComponent(segmentsOf(path).at(-1) ?? '')
  const words = last.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The nearest ancestor route that renders UI: one back, always to it. */
export function projectsParentRoute(pathname: string): TopBarBack | null {
  const segments = segmentsOf(pathname)
  const override = overrideFor(segments)
  if (override) return { href: override, label: labelFor(override) }
  if (segments.length === 0) return null
  let parent = segments.slice(0, -1)
  while (parent.length > 0 && !rendersUi(parent)) parent = parent.slice(0, -1)
  const href = pathOf(parent)
  return { href, label: labelFor(href) }
}

/** The configuration and back target for a Projects `pathname`. */
export function resolveProjectsTopBar(pathname: string): ResolvedTopBar {
  const segments = segmentsOf(pathname)
  const path = pathOf(segments)

  if (REDIRECTS.has(path)) return { config: 'none', back: null }
  if (
    ROOT_LISTS.has(path) ||
    ROOT_LIST_PATTERNS.some((pattern) => matches(pattern, segments))
  )
    return { config: 'root-list', back: null }
  if (ROOT_PAGES.has(path)) return { config: 'root-page', back: null }

  const back = projectsParentRoute(path)
  const last = segments.at(-1) ?? ''
  if (FORM_SEGMENTS.has(last)) return { config: 'form', back }
  if (isRecord(segments)) return { config: 'record', back }
  if (PUSHED_PAGES.includes(path)) return { config: 'pushed-page', back }
  return { config: 'pushed-list', back }
}
