'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { openCommandMenu } from '@/components/patterns/command-menu'
import { openQuickCreateIssue } from '@/lib/quick-create'
import { useInteractionPreferences } from './interaction-preferences.js'

import {
  SHORTCUTS,
  createShortcutMatcher,
  isShortcutSuppressed,
  shortcutLabel,
  type ShortcutAction,
} from './registry'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/design-system/overlays/dialog'

type Handler = () => void
const handlers = new Map<ShortcutAction, Set<Handler>>()

/** Registers a handler for a registry action while the caller is mounted. */
export function useShortcutHandler(
  action: ShortcutAction,
  handler: Handler | null
) {
  const ref = useRef(handler)
  ref.current = handler
  const active = handler !== null
  useEffect(() => {
    if (!active) return
    const call: Handler = () => ref.current?.()
    const set = handlers.get(action) ?? new Set<Handler>()
    set.add(call)
    handlers.set(action, set)
    return () => {
      set.delete(call)
    }
  }, [action, active])
}

/** Runs registered handlers for an action; returns whether any handled it. */
export function dispatchShortcut(action: ShortcutAction): boolean {
  const set = handlers.get(action)
  if (!set || set.size === 0) return false
  // The most recently mounted owner wins.
  ;[...set].at(-1)!()
  return true
}

const NAVIGATION: Partial<Record<ShortcutAction, string>> = {
  'go-inbox': '/inbox',
  'go-projects': '/projects',
  'go-triage': '/triage',
}

/** Mounted once by the shell: the only global keydown owner for shortcuts. */
export function ProjectsShortcutsHost({
  triageEnabled = true,
}: {
  triageEnabled?: boolean
}) {
  const router = useRouter()
  const { shortcuts } = useInteractionPreferences()
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    if (!shortcuts) return
    const matcher = createShortcutMatcher()
    function onKeyDown(event: KeyboardEvent) {
      if (isShortcutSuppressed(event)) {
        matcher.reset()
        return
      }
      const key = event.key
      // Enter on a focused button or link keeps its native meaning.
      if (key === 'Enter' && event.target !== document.body) return
      const action = matcher.feed(key.length === 1 ? key : key.toLowerCase())
      if (!action) return
      const route = NAVIGATION[action]
      if (route) {
        if (action === 'go-triage' && !triageEnabled) return
        event.preventDefault()
        router.push(route)
        return
      }
      if (action === 'help') {
        event.preventDefault()
        setHelpOpen(true)
      } else if (action === 'search') {
        event.preventDefault()
        openCommandMenu()
      } else if (action === 'create-issue') {
        event.preventDefault()
        openQuickCreateIssue()
      } else if (dispatchShortcut(action)) {
        event.preventDefault()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [router, triageEnabled, shortcuts])

  if (!shortcuts) return null

  const groups = ['Global', 'Navigation', 'Issues'] as const
  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent aria-label="Keyboard shortcuts">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        {groups.map((group) => (
          <section key={group} aria-label={group}>
            <h3 className="text-fg-muted text-caption pb-1 font-medium">
              {group}
            </h3>
            <dl className="text-small flex flex-col gap-1">
              {SHORTCUTS.filter((shortcut) => shortcut.group === group).map(
                (shortcut) => (
                  <div key={shortcut.id} className="flex justify-between">
                    <dt>{shortcut.label}</dt>
                    <dd>
                      <kbd>{shortcutLabel(shortcut.id)}</kbd>
                    </dd>
                  </div>
                )
              )}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  )
}
