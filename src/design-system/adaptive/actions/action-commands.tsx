'use client'

import * as React from 'react'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'

import {
  isOverlayMounted,
  openOverlay,
  overlayRegistryVersion,
  subscribeOverlayRegistry,
} from '../overlay/overlay-registry'
import type { JsonValue, PageAction } from './types'

export type ActionHandler = (args?: JsonValue) => void

/** Commands every page has without registering them. */
export const BUILT_IN_COMMANDS = ['refresh'] as const

type CommandStore = {
  register: (command: string, handler: ActionHandler) => () => void
  get: (command: string) => ActionHandler | undefined
  subscribe: (listener: () => void) => () => void
  version: () => number
}

function createCommandStore(): CommandStore {
  // A stack per command: the most recently mounted page's handler wins.
  const handlers = new Map<string, ActionHandler[]>()
  const listeners = new Set<() => void>()
  let version = 0
  const notify = () => {
    version += 1
    for (const listener of listeners) listener()
  }
  return {
    register(command, handler) {
      handlers.set(command, [...(handlers.get(command) ?? []), handler])
      notify()
      return () => {
        const next = (handlers.get(command) ?? []).filter(
          (entry) => entry !== handler
        )
        if (next.length) handlers.set(command, next)
        else handlers.delete(command)
        notify()
      }
    },
    get(command) {
      const stack = handlers.get(command)
      return stack?.[stack.length - 1]
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    version: () => version,
  }
}

// Outside a provider (unit tests, the gallery) commands share one store.
const fallbackStore = createCommandStore()
const CommandStoreContext = React.createContext<CommandStore>(fallbackStore)

/** Holds the command handlers of the current page. Mounted once in `Shell`. */
export function ActionCommandsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [store] = React.useState(createCommandStore)
  return (
    <CommandStoreContext.Provider value={store}>
      {children}
    </CommandStoreContext.Provider>
  )
}

/**
 * Registers handlers for `kind: 'command'` page actions from a page's client
 * island. Handlers may change every render; the registration follows the
 * latest ones.
 */
export function useActionCommands(handlers: Record<string, ActionHandler>) {
  const store = React.useContext(CommandStoreContext)
  const latest = React.useRef(handlers)
  React.useEffect(() => {
    latest.current = handlers
  })
  const commands = Object.keys(handlers).sort().join('\n')
  React.useEffect(() => {
    if (!commands) return
    const releases = commands
      .split('\n')
      .map((command) =>
        store.register(command, (args) => latest.current[command]?.(args))
      )
    return () => {
      for (const release of releases) release()
    }
  }, [commands, store])
}

/**
 * Whether an action can run now: links always can; a command needs a
 * registered handler (or is built in); an overlay action needs its overlay
 * mounted. The server render and hydration treat commands and overlays as
 * available, so the markup matches.
 */
export function useActionAvailability(): (action: PageAction) => boolean {
  const store = React.useContext(CommandStoreContext)
  const commandsVersion = React.useSyncExternalStore(
    store.subscribe,
    store.version,
    () => 0
  )
  const overlaysVersion = React.useSyncExternalStore(
    subscribeOverlayRegistry,
    overlayRegistryVersion,
    () => 0
  )
  const hydrated = React.useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  )
  return (action: PageAction) => {
    if (action.kind === 'link') return true
    // Both versions are 0 until something registers; reading them here ties
    // the answer to the registries for memoization.
    if (!hydrated || commandsVersion + overlaysVersion < 0) return true
    if (action.kind === 'overlay') return isOverlayMounted(action.overlay)
    return (
      (BUILT_IN_COMMANDS as readonly string[]).includes(action.command) ||
      Boolean(store.get(action.command))
    )
  }
}

const subscribeNothing = () => () => {}

/** Runs a page action: follows its link, calls its command or opens its overlay. */
export function useRunAction(): (action: PageAction) => void {
  const store = React.useContext(CommandStoreContext)
  const router = React.useContext(AppRouterContext)
  return React.useCallback(
    (action: PageAction) => {
      if (action.disabled) return
      if (action.kind === 'link') {
        if (router) router.push(action.href)
        else window.location.assign(action.href)
        return
      }
      if (action.kind === 'overlay') {
        openOverlay(action.overlay)
        return
      }
      const handler = store.get(action.command)
      if (handler) {
        handler(action.args)
        return
      }
      if (action.command === 'refresh') router?.refresh()
    },
    [router, store]
  )
}

const warned = new Set<string>()

/**
 * The action as it should render: a command or overlay with nothing to run it
 * is disabled with the reason "Not available" (and warns once in
 * development).
 */
export function useResolvedActions(
  actions: readonly PageAction[]
): PageAction[] {
  const available = useActionAvailability()
  const resolved = actions.map((action) =>
    available(action)
      ? action
      : {
          ...action,
          disabled: true,
          disabledReason: action.disabledReason ?? 'Not available',
        }
  )
  const missing = resolved
    .filter((action, index) => action !== actions[index])
    .map((action) => action.id)
    .join(',')
  React.useEffect(() => {
    if (process.env.NODE_ENV === 'production' || !missing) return
    for (const id of missing.split(',')) {
      if (warned.has(id)) continue
      warned.add(id)
      console.warn(
        `Page action "${id}" has no registered handler; it renders disabled.`
      )
    }
  }, [missing])
  return resolved
}
