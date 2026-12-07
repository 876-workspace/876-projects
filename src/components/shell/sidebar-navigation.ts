import type {
  NavEntry,
  NavGroupDefinition,
} from '@876/projects/shared/core/access/index'

const HIDDEN_SIDEBAR_HREFS: ReadonlySet<string> = new Set([
  '/time',
  '/x/time-tracking',
  '/x/delivery-library',
  '/board',
  '/labels',
  '/settings/users',
])

type DesktopGroupKey = 'primary' | 'workspace' | 'track' | 'settings'

type DesktopGroupSpec = {
  readonly key: DesktopGroupKey
  readonly label?: string
  readonly keys: readonly string[]
}

const PRIMARY_GROUP: DesktopGroupSpec = {
  key: 'primary',
  keys: ['dashboard', 'inbox', 'my-work', 'review'],
}

const WORKSPACE_GROUP: DesktopGroupSpec = {
  key: 'workspace',
  label: 'Workspace',
  keys: [
    'projects',
    'initiatives',
    'goals',
    'docs',
    'customers',
    'dashboards',
    'reports',
  ],
}

const TRACK_GROUP: DesktopGroupSpec = {
  key: 'track',
  label: 'Track',
  keys: ['issues', 'cycles', 'calendar', 'delivery', 'agents', 'fleet'],
}

const SETTINGS_GROUP: DesktopGroupSpec = {
  key: 'settings',
  keys: ['settings'],
}

const DESKTOP_GROUPS: readonly DesktopGroupSpec[] = [
  PRIMARY_GROUP,
  WORKSPACE_GROUP,
  TRACK_GROUP,
  SETTINGS_GROUP,
]

const KNOWN_ENTRY_KEYS: ReadonlySet<string> = new Set(
  DESKTOP_GROUPS.flatMap((spec) => spec.keys)
)

function buildDesktopGroup(
  spec: DesktopGroupSpec,
  entriesByKey: ReadonlyMap<string, NavEntry>,
  extras: readonly NavEntry[]
): NavGroupDefinition | null {
  const entries: NavEntry[] = []
  for (const key of spec.keys) {
    const entry = entriesByKey.get(key)
    if (entry) entries.push(entry)
  }
  entries.push(...extras)
  if (entries.length === 0) return null
  return spec.label
    ? { key: spec.key, label: spec.label, entries }
    : { key: spec.key, entries }
}

/**
 * Arranges merged, permission-filtered navigation for the desktop sidebar rail
 * without altering the shared navigation consumed by mobile and command search.
 */
export function arrangeSidebarNavigation(
  groups: readonly NavGroupDefinition[]
): NavGroupDefinition[] {
  const entriesByKey = new Map<string, NavEntry>()
  const extraByDesktopGroup: Record<DesktopGroupKey, NavEntry[]> = {
    primary: [],
    workspace: [],
    track: [],
    settings: [],
  }
  const unknownGroups: NavGroupDefinition[] = []

  for (const group of groups) {
    const remainingEntries: NavEntry[] = []

    for (const entry of group.entries) {
      if (HIDDEN_SIDEBAR_HREFS.has(entry.href)) continue

      if (KNOWN_ENTRY_KEYS.has(entry.key)) {
        if (!entriesByKey.has(entry.key)) {
          entriesByKey.set(entry.key, entry)
        }
        continue
      }

      if (group.key === 'work' || group.key === 'workspace') {
        extraByDesktopGroup.workspace.push(entry)
      } else if (
        group.key === 'primary' ||
        group.key === 'track' ||
        group.key === 'settings'
      ) {
        extraByDesktopGroup[group.key].push(entry)
      } else {
        remainingEntries.push(entry)
      }
    }

    if (remainingEntries.length > 0) {
      unknownGroups.push({
        ...group,
        entries: remainingEntries,
      })
    }
  }

  const arranged: NavGroupDefinition[] = []

  for (const spec of [PRIMARY_GROUP, WORKSPACE_GROUP, TRACK_GROUP]) {
    const built = buildDesktopGroup(
      spec,
      entriesByKey,
      extraByDesktopGroup[spec.key]
    )
    if (built) arranged.push(built)
  }

  arranged.push(...unknownGroups)

  const settings = buildDesktopGroup(
    SETTINGS_GROUP,
    entriesByKey,
    extraByDesktopGroup.settings
  )
  if (settings) arranged.push(settings)

  return arranged
}
