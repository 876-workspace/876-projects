/**
 * The single shortcut registry: action id to key sequence. The command menu
 * labels and the `?` help sheet both read from here, and the global key
 * handler matches against it, so a binding cannot drift between them.
 */
export type ShortcutAction =
  | 'create-issue'
  | 'search'
  | 'go-inbox'
  | 'go-projects'
  | 'go-triage'
  | 'set-status'
  | 'set-assignee'
  | 'set-priority'
  | 'set-labels'
  | 'edit'
  | 'toggle-select'
  | 'move-down'
  | 'move-up'
  | 'open'
  | 'back'
  | 'help'

export type ShortcutDefinition = {
  id: ShortcutAction
  /** Lower-case key values pressed in order, e.g. ['g', 'i']. */
  keys: readonly string[]
  label: string
  group: 'Global' | 'Navigation' | 'Issues'
}

export const SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: 'create-issue', keys: ['c'], label: 'Create issue', group: 'Global' },
  { id: 'search', keys: ['/'], label: 'Search issues', group: 'Global' },
  { id: 'help', keys: ['?'], label: 'Keyboard shortcuts', group: 'Global' },
  { id: 'go-inbox', keys: ['g', 'i'], label: 'Go to inbox', group: 'Navigation' },
  { id: 'go-projects', keys: ['g', 'p'], label: 'Go to projects', group: 'Navigation' },
  { id: 'go-triage', keys: ['g', 't'], label: 'Go to triage', group: 'Navigation' },
  { id: 'set-status', keys: ['s'], label: 'Set status', group: 'Issues' },
  { id: 'set-assignee', keys: ['a'], label: 'Set assignee', group: 'Issues' },
  { id: 'set-priority', keys: ['p'], label: 'Set priority', group: 'Issues' },
  { id: 'set-labels', keys: ['l'], label: 'Set labels', group: 'Issues' },
  { id: 'edit', keys: ['e'], label: 'Edit issue', group: 'Issues' },
  { id: 'toggle-select', keys: ['x'], label: 'Select issue', group: 'Issues' },
  { id: 'move-down', keys: ['j'], label: 'Move down', group: 'Issues' },
  { id: 'move-up', keys: ['k'], label: 'Move up', group: 'Issues' },
  { id: 'open', keys: ['enter'], label: 'Open issue', group: 'Issues' },
  { id: 'back', keys: ['escape'], label: 'Back or clear selection', group: 'Issues' },
]

/** Reports duplicate bindings and bindings shadowed by a shorter prefix. */
export function findShortcutConflicts(
  definitions: readonly ShortcutDefinition[] = SHORTCUTS
): string[] {
  const conflicts: string[] = []
  const ids = new Set<string>()
  for (const [index, a] of definitions.entries()) {
    if (ids.has(a.id)) conflicts.push(`duplicate action ${a.id}`)
    ids.add(a.id)
    for (const b of definitions.slice(index + 1)) {
      const length = Math.min(a.keys.length, b.keys.length)
      if (a.keys.slice(0, length).join(' ') === b.keys.slice(0, length).join(' '))
        conflicts.push(`${a.id} conflicts with ${b.id}`)
    }
  }
  return conflicts
}

export function shortcutKeys(id: ShortcutAction): readonly string[] {
  return SHORTCUTS.find((shortcut) => shortcut.id === id)?.keys ?? []
}

function displayKey(key: string): string {
  if (key === 'enter') return 'Enter'
  if (key === 'escape') return 'Esc'
  return key.length === 1 ? key.toUpperCase() : key
}

/** Human label such as `G then I`, shared by the menu and the help sheet. */
export function shortcutLabel(id: ShortcutAction): string {
  return shortcutKeys(id).map(displayKey).join(' then ')
}

/** Keyboard events that must never trigger a shortcut. */
export function isShortcutSuppressed(event: {
  target: EventTarget | null
  defaultPrevented?: boolean
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
}): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
    return true
  const target = event.target
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement))
    return false
  return (
    target.isContentEditable ||
    !!target.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="combobox"]'
    )
  )
}

export const SEQUENCE_TIMEOUT_MS = 1000

/** Stateful matcher for multi-key sequences such as `G` then `I`. */
export function createShortcutMatcher(
  definitions: readonly ShortcutDefinition[] = SHORTCUTS
) {
  let buffer: string[] = []
  let last = 0
  return {
    /** Returns the matched action, or null while pending or unmatched. */
    feed(key: string, now: number = Date.now()): ShortcutAction | null {
      const normalized = key.toLowerCase()
      if (now - last > SEQUENCE_TIMEOUT_MS) buffer = []
      last = now
      const attempt = [...buffer, normalized]
      const exact = definitions.find(
        (d) => d.keys.join(' ') === attempt.join(' ')
      )
      if (exact) {
        buffer = []
        return exact.id
      }
      if (
        definitions.some(
          (d) =>
            d.keys.length > attempt.length &&
            attempt.every((value, i) => d.keys[i] === value)
        )
      ) {
        buffer = attempt
        return null
      }
      buffer = []
      if (attempt.length > 1) return this.feed(normalized, now)
      return null
    },
    reset() {
      buffer = []
    },
  }
}

const NAV_ACTIONS: Readonly<Record<string, ShortcutAction>> = {
  '/inbox': 'go-inbox',
  '/projects': 'go-projects',
  '/triage': 'go-triage',
}

/** The shortcut label for a navigation href, when the registry binds one. */
export function navigationShortcut(href: string): string | undefined {
  const action = NAV_ACTIONS[href]
  return action ? shortcutLabel(action) : undefined
}
