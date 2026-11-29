'use client'

import { useSyncExternalStore } from 'react'

import { Monitor, Moon, Sun } from '@/components/ui/icons'
import { useTheme, type Theme } from '@/components/ui/components/theme'
import { cn } from '@/lib/utils'

const OPTIONS: readonly { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

function subscribe() {
  return () => {}
}

/**
 * Segmented Light / Dark / System switch (Console D05). System is always
 * offered so a stored `system` choice renders visibly selected.
 */
export function ThemeToggle({
  showIcons = true,
  className,
}: {
  /** Drop the glyphs, as the phone account sheet does. */
  showIcons?: boolean
  className?: string
}) {
  const { theme, setTheme } = useTheme()
  // The stored choice is only known on the client, so the first paint shows no
  // selection rather than flashing a wrong one.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      data-slot="theme-toggle"
      className={cn('projects-phone-segmented', className)}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const selected = mounted && theme === value

        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            data-active={selected}
            onClick={() => setTheme(value)}
            className="projects-phone-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            {showIcons ? (
              <Icon aria-hidden="true" className="size-4 shrink-0" />
            ) : null}
            {label}
          </button>
        )
      })}
    </div>
  )
}
