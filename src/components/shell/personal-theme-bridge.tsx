'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { PersonalTheme } from '@876/projects/preferences'
import { useTheme, type Theme } from '@/components/ui/components/theme'
import {
  forgetPageBackground,
  savePageBackground,
} from '@/components/ui/lib/page-background'
import { request } from '@/lib/client/request'
import { personalThemeColors } from '@/lib/personalization/theme-colors'

type ThemeChoice = { value: PersonalTheme; revision: number }

function themeValue(current: PersonalTheme, next: Theme): PersonalTheme {
  return current.mode === 'custom' ? { ...current, base: next } : { mode: next }
}

/** Keeps signed-in workspace themes separate from the browser's logged-out fallback. */
export function PersonalThemeBridge({
  initial,
  workspaceId,
}: {
  initial: ThemeChoice
  workspaceId: string
}) {
  const router = useRouter()
  const refresh = useRef(router.refresh)
  useEffect(() => {
    refresh.current = router.refresh
  }, [router])
  const { setPersonalThemeScope, resolvedTheme } = useTheme()
  const [previousInitial, setPreviousInitial] = useState(initial)
  const [choice, setChoice] = useState<ThemeChoice>(initial)
  if (previousInitial !== initial) {
    setPreviousInitial(initial)
    setChoice(initial)
  }
  const saved = useRef<ThemeChoice>(initial)
  useEffect(() => {
    saved.current = initial
  }, [initial])
  const busy = useRef(false)
  const pending = useRef<Theme | null>(null)

  const select = useCallback(
    async (next: Theme) => {
      const value = themeValue(saved.current.value, next)
      // A fresh row is given a nonzero provisional revision for rendering only.
      setChoice({ value, revision: Math.max(1, saved.current.revision) })
      if (busy.current) {
        pending.current = next
        return
      }
      busy.current = true
      try {
        let currentNext: Theme | null = next
        while (currentNext !== null) {
          const base = saved.current
          const nextValue = themeValue(base.value, currentNext)
          const response = await request<ThemeChoice>('/api/personal-theme', {
            method: 'PATCH',
            body: JSON.stringify({
              value: nextValue,
              revision: base.revision,
              workspaceId,
            }),
          })
          if (response.data) {
            saved.current = response.data
            if (pending.current !== null) {
              currentNext = pending.current
              pending.current = null
            } else {
              setChoice(response.data)
              currentNext = null
            }
          } else {
            pending.current = null
            setChoice(base)
            toast.error(
              response.error?.message ??
                'The personal theme could not be saved.'
            )
            if (
              response.error?.code === 'projects/preference-revision-conflict'
            )
              refresh.current()
            currentNext = null
          }
        }
      } finally {
        busy.current = false
      }
    },
    [workspaceId]
  )

  const mode =
    choice.revision === 0
      ? null
      : choice.value.mode === 'custom'
        ? choice.value.base
        : choice.value.mode
  useEffect(() => {
    setPersonalThemeScope({ theme: mode, select })
    return () => setPersonalThemeScope(null)
  }, [mode, select, setPersonalThemeScope])

  // The mode and background are left for the next load's first paint. From here
  // the theme class decides the background, so the one painted before the
  // stylesheet is taken off.
  useEffect(() => {
    if (mode) savePageBackground(mode)
    else forgetPageBackground()
    document.documentElement.style.background = ''
  }, [mode])

  const accent = choice.value.mode === 'custom' ? choice.value.accent : null
  useEffect(() => {
    if (!accent) return
    const colors = personalThemeColors(accent, resolvedTheme)
    if (!colors) return
    const { style } = document.documentElement
    const previous = Object.keys(colors).map(
      (key) => [key, style.getPropertyValue(key)] as const
    )
    for (const [key, value] of Object.entries(colors))
      style.setProperty(key, value)
    return () => {
      for (const [key, prior] of previous) {
        if (prior) style.setProperty(key, prior)
        else style.removeProperty(key)
      }
    }
  }, [accent, resolvedTheme])

  return null
}
