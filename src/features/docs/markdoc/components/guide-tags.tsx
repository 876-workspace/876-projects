'use client'

import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

// ---------------------------------------------------------------------------
// Callout (§4.2 #7)
// ---------------------------------------------------------------------------

const CALLOUT_STYLES: Record<
  string,
  { label: string; border: string; bg: string; heading: string }
> = {
  note: {
    label: 'Note',
    border: 'border-sky-500/40',
    bg: 'bg-sky-500/[0.05]',
    heading: 'text-sky-800 dark:text-sky-300',
  },
  tip: {
    label: 'Tip',
    border: 'border-sky-500/40',
    bg: 'bg-sky-500/[0.05]',
    heading: 'text-sky-800 dark:text-sky-300',
  },
  caution: {
    label: 'Caution',
    border: 'border-amber-500/50',
    bg: 'bg-amber-500/[0.06]',
    heading: 'text-amber-800 dark:text-amber-300',
  },
  warning: {
    label: 'Warning',
    border: 'border-red-500/50',
    bg: 'bg-red-500/[0.06]',
    heading: 'text-red-800 dark:text-red-300',
  },
  mistake: {
    label: 'Common mistake',
    border: 'border-red-500/40',
    bg: 'bg-red-500/[0.05]',
    heading: 'text-red-800 dark:text-red-300',
  },
  preview: {
    label: 'Preview',
    border: 'border-violet-500/40',
    bg: 'bg-violet-500/[0.05]',
    heading: 'text-violet-800 dark:text-violet-300',
  },
  regional: {
    label: 'Regional considerations',
    border: 'border-line',
    bg: 'bg-fg/[0.03]',
    heading: 'text-fg',
  },
}

/** Typed Stripe-style callout (`{% callout %}`, spec §4.2 #7). */
export function Callout({
  id,
  type = 'note',
  title,
  region,
  children,
}: {
  id?: string
  type?:
    | 'note'
    | 'caution'
    | 'warning'
    | 'mistake'
    | 'tip'
    | 'preview'
    | 'regional'
  title?: string
  region?: string
  children?: ReactNode
}) {
  const tone = CALLOUT_STYLES[type] ?? CALLOUT_STYLES.note!
  const headingText = title ?? tone.label

  return (
    <aside
      id={id}
      role="note"
      aria-label={headingText}
      data-markdoc-tag="callout"
      data-callout-type={type}
      className={`my-4 rounded-lg border border-l-4 px-4 py-3 ${tone.border} ${tone.bg}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className={`text-small font-semibold ${tone.heading}`}>
          {headingText}
        </p>
        {title && title.toLowerCase() !== tone.label.toLowerCase() ? (
          <span className="text-fg-muted text-caption">{tone.label}</span>
        ) : null}
        {region ? (
          <span className="border-line bg-surface text-fg-muted text-caption rounded border px-1.5 py-0.5 font-mono">
            {region}
          </span>
        ) : null}
      </div>
      <div className="text-fg/90 text-small mt-1.5 leading-relaxed [&>p]:my-1.5 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
        {children}
      </div>
    </aside>
  )
}

// ---------------------------------------------------------------------------
// Steps & Step (§4.2 #8)
// ---------------------------------------------------------------------------

const STEP_SCOPE_LABELS: Record<string, string> = {
  client: 'Client-side',
  server: 'Server-side',
  dashboard: 'Dashboard',
  api: 'API',
  operator: 'Operator',
}

/** Ordered steps container (`{% steps %}`, spec §4.2 #8). */
export function Steps({
  id,
  variant = 'numbered',
  children,
}: {
  id?: string
  variant?: 'numbered' | 'collapsible' | 'checklist'
  children?: ReactNode
}) {
  return (
    <ol
      id={id}
      data-markdoc-tag="steps"
      data-steps-variant={variant}
      className="my-4 flex list-none flex-col gap-3 pl-0"
    >
      {children}
    </ol>
  )
}

/** Single step item (`{% step %}`, spec §4.2 #8). */
export function Step({
  id,
  title,
  scope,
  expanded = true,
  destructive = false,
  stepNumber = 1,
  stepsVariant = 'numbered',
  children,
}: {
  id?: string
  title: string
  scope?: 'client' | 'server' | 'dashboard' | 'api' | 'operator'
  expanded?: boolean
  destructive?: boolean
  stepNumber?: number
  stepsVariant?: 'numbered' | 'collapsible' | 'checklist'
  children?: ReactNode
}) {
  const [open, setOpen] = useState(expanded)
  const contentId = useId()
  const isCollapsible = stepsVariant === 'collapsible' || !expanded

  const badge = (
    <span
      aria-hidden="true"
      className="bg-fg/[0.08] text-fg text-caption inline-flex size-6 shrink-0 items-center justify-center rounded-full font-mono font-semibold"
    >
      {stepsVariant === 'checklist' ? '✓' : stepNumber}
    </span>
  )

  const metaBadges = (
    <>
      {scope ? (
        <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 font-normal">
          {STEP_SCOPE_LABELS[scope] ?? scope}
        </span>
      ) : null}
      {destructive ? (
        <span className="bg-red-500/12 text-red-700 dark:text-red-300 text-caption rounded px-1.5 py-0.5 font-medium">
          Destructive
        </span>
      ) : null}
    </>
  )

  return (
    <li
      id={id}
      data-markdoc-tag="step"
      data-step-scope={scope}
      data-destructive={destructive ? 'true' : undefined}
      className="border-line rounded-lg border px-4 py-3"
    >
      {isCollapsible ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((prev) => !prev)}
          className="focus-visible:outline-info flex w-full cursor-pointer items-center justify-between gap-2 text-left focus-visible:outline-2"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {badge}
            <span className="text-fg text-body font-semibold">{title}</span>
            {metaBadges}
          </span>
          <span aria-hidden="true" className="text-fg-muted shrink-0 text-xs">
            {open ? '▾' : '▸'}
          </span>
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          <span className="text-fg text-body font-semibold">{title}</span>
          {metaBadges}
        </div>
      )}
      {open ? (
        <div
          id={contentId}
          className="text-fg/90 text-small mt-2.5 pl-8 leading-relaxed [&>p]:my-1.5 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0"
        >
          {children}
        </div>
      ) : null}
    </li>
  )
}

// ---------------------------------------------------------------------------
// Tabs & Tab (§4.2 #9)
// ---------------------------------------------------------------------------

type TabsContextValue = {
  activeKey: string
  baseId: string
  tabKeys: string[]
}

const TabsContext = createContext<TabsContextValue>({
  activeKey: '',
  baseId: '',
  tabKeys: [],
})

function tabStorageKey(syncKey: string): string {
  return `docs.tabs.${syncKey}`
}

function tabEventName(syncKey: string): string {
  return `docs:tabs:${syncKey}`
}

function useSyncedTab(syncKey: string | undefined): string | null {
  return useSyncExternalStore(
    (onChange) => {
      if (!syncKey || typeof window === 'undefined') return () => {}
      const eventName = tabEventName(syncKey)
      window.addEventListener(eventName, onChange)
      window.addEventListener('storage', onChange)
      return () => {
        window.removeEventListener(eventName, onChange)
        window.removeEventListener('storage', onChange)
      }
    },
    () => {
      if (!syncKey || typeof window === 'undefined') return null
      try {
        return window.localStorage.getItem(tabStorageKey(syncKey))
      } catch {
        return null
      }
    },
    () => null
  )
}

function writeSyncedTab(syncKey: string, key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(tabStorageKey(syncKey), key)
  } catch {
    // Storage may be disabled.
  }
  try {
    window.dispatchEvent(new CustomEvent(tabEventName(syncKey), { detail: key }))
  } catch {
    // Ignore event dispatch failures.
  }
}

/** Synced multi-path content tabs (`{% tabs %}`, spec §4.2 #9). */
export function Tabs({
  id,
  syncKey,
  defaultTab,
  tabs = [],
  children,
}: {
  id?: string
  syncKey?: string
  defaultTab?: string
  tabs?: Array<{ key: string; label: string }>
  children?: ReactNode
}) {
  const baseId = useId()
  const synced = useSyncedTab(syncKey)
  const [chosen, setChosen] = useState<string | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  if (tabs.length === 0) return null

  const resolveKey = (candidate: string | null | undefined): string | null => {
    if (!candidate) return null
    const found =
      tabs.find((t) => t.key === candidate) ??
      tabs.find((t) => t.label === candidate)
    return found ? found.key : null
  }

  const activeKey =
    resolveKey(synced) ??
    resolveKey(chosen) ??
    resolveKey(defaultTab) ??
    tabs[0]!.key

  function select(key: string) {
    setChosen(key)
    if (syncKey) writeSyncedTab(syncKey, key)
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    let nextIndex = -1
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = tabs.length - 1
    if (nextIndex === -1) return
    event.preventDefault()
    select(tabs[nextIndex]!.key)
    tabRefs.current[nextIndex]?.focus()
  }

  const tabKeys = tabs.map((t) => t.key)

  return (
    <TabsContext.Provider value={{ activeKey, baseId, tabKeys }}>
      <div
        id={id}
        data-markdoc-tag="tabs"
        data-sync-key={syncKey}
        className="border-line my-4 rounded-lg border"
      >
        <div
          role="tablist"
          aria-label="Content tabs"
          className="border-line flex flex-wrap gap-1 border-b px-2 pt-2"
        >
          {tabs.map((tab, index) => {
            const selected = tab.key === activeKey
            return (
              <button
                key={tab.key}
                ref={(node) => {
                  tabRefs.current[index] = node
                }}
                id={`${baseId}-tab-${index}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${index}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(tab.key)}
                onKeyDown={(event) => onKeyDown(index, event)}
                className={`focus-visible:outline-info text-small cursor-pointer rounded-t-md px-3 py-1.5 font-medium focus-visible:outline-2 ${
                  selected
                    ? 'bg-fg/[0.08] text-fg'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
        <div className="p-4">{children}</div>
      </div>
    </TabsContext.Provider>
  )
}

/** One tab panel inside `{% tabs %}` (`{% tab %}`, spec §4.2 #9). */
export function Tab({
  id,
  label,
  value,
  tabKey,
  children,
}: {
  id?: string
  label: string
  value?: string
  tabKey?: string
  children?: ReactNode
}) {
  const { activeKey, baseId, tabKeys } = useContext(TabsContext)
  const resolvedKey = tabKey ?? value ?? label
  const index = tabKeys.indexOf(resolvedKey)
  // If rendered outside a `Tabs` container, show content directly.
  const isActive = tabKeys.length === 0 || activeKey === resolvedKey

  if (!isActive) return null

  return (
    <div
      id={id ?? (index >= 0 ? `${baseId}-panel-${index}` : undefined)}
      role="tabpanel"
      aria-labelledby={index >= 0 ? `${baseId}-tab-${index}` : undefined}
      data-markdoc-tag="tab"
      data-tab-label={label}
      className="text-small leading-relaxed [&>p]:my-2 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0"
    >
      {children}
    </div>
  )
}
