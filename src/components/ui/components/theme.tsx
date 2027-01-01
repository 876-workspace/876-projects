'use client'

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'

import { readSavedThemeMode } from '../lib/page-background.js'
import { silenceScriptTagWarning } from '../lib/silence-script-tag-warning.js'
import { THEME_STORAGE_KEY } from '../lib/theme-storage.js'

// Installed at module scope so it is in place before React hydrates the tree
// containing ThemeScript. See the helper for why the warning is a false
// positive here.
silenceScriptTagWarning()

/** The user's explicit choice. `system` follows the OS preference. */
export type Theme = 'light' | 'dark' | 'system'
/** What `system` actually resolved to. Never `system`. */
export type ResolvedTheme = 'light' | 'dark'

export { THEME_STORAGE_KEY } from '../lib/theme-storage.js'

const DARK_QUERY = '(prefers-color-scheme: dark)'

type PersonalThemeScope = {
  theme: Theme | null
  select: (theme: Theme) => void
}

type ThemeContextValue = {
  /** The user's explicit choice, including `system`. */
  theme: Theme
  /** The choice with `system` resolved to a concrete theme. */
  resolvedTheme: ResolvedTheme
  /** The OS preference, regardless of the active choice. */
  systemTheme: ResolvedTheme
  setTheme: (theme: Theme) => void
  /**
   * Sets the organization's default color mode, used only while the member
   * has never chosen one. It is never written to the member's storage.
   */
  setOrganizationDefault: (theme: Theme | null) => void
  setPersonalThemeScope: (scope: PersonalThemeScope | null) => void
  themes: readonly Theme[]
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

const FALLBACK: ThemeContextValue = {
  theme: 'system',
  resolvedTheme: 'light',
  systemTheme: 'light',
  setTheme: () => {},
  setOrganizationDefault: () => {},
  setPersonalThemeScope: () => {},
  themes: ['light', 'dark', 'system'],
}

/**
 * Reads and sets the active theme.
 *
 * Safe to call outside a `ThemeProvider` — it degrades to a light, read-only
 * value rather than throwing, so a component can be rendered in isolation
 * (a test, a Storybook story) without a provider above it.
 */
export function useTheme(): ThemeContextValue {
  return use(ThemeContext) ?? FALLBACK
}

/**
 * Applies the theme to `<html>`: the `class` the CSS keys off, plus
 * `color-scheme` so browser-native UI (form controls, scrollbars) matches.
 */
function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement
  root.classList.remove('light', 'dark')
  root.classList.add(resolved)
  root.style.colorScheme = resolved
}

function parseTheme(value: string | null): Theme | null {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : null
}

/** The member's explicit choice, or null when they have never made one. */
function readStoredTheme(): Theme | null {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    // Private browsing, disabled storage — fall through to the default.
    return null
  }
}

function readSystemTheme(): ResolvedTheme {
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

/**
 * Theme state for an 876 app. Renders no markup of its own.
 *
 * The pre-paint class is applied by {@link ThemeScript}, which belongs in the
 * document `<head>`; this provider only owns the state after hydration. That
 * split is deliberate — a provider that also emitted the blocking script would
 * be rendering a `<script>` from a client component, which React never
 * executes on the client and warns about in development.
 */
export function ThemeProvider({
  children,
  forcedTheme,
}: {
  children: ReactNode
  /**
   * Pins the rendered theme, ignoring the stored choice. For a surface that
   * only has a light design (a printable document, an embedded widget). The
   * user's stored preference is left untouched, so it applies again elsewhere.
   */
  forcedTheme?: ResolvedTheme
}) {
  // These initializers are lazy: they touch `localStorage`/`matchMedia`, which
  // do not exist during SSR. On the server the state starts at the same values
  // ThemeScript's fallback assumes, and the first effect corrects it.
  const [storedTheme, setThemeState] = useState<Theme | null>(() =>
    typeof window === 'undefined' ? null : readStoredTheme()
  )
  const [organizationDefault, setOrganizationDefault] = useState<Theme | null>(
    null
  )
  const [personal, setPersonal] = useState<PersonalThemeScope | null>(null)
  // The signed-in person's saved mode as this device last knew it. It holds
  // until their theme arrives, which then replaces it, with nothing if they
  // have none.
  const [savedMode, setSavedMode] = useState<Theme | null>(() =>
    typeof window === 'undefined' ? null : readSavedThemeMode()
  )
  const theme =
    personal?.theme ??
    savedMode ??
    storedTheme ??
    organizationDefault ??
    'system'
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() =>
    typeof window === 'undefined' ? 'light' : readSystemTheme()
  )

  const resolvedTheme =
    forcedTheme ?? (theme === 'system' ? systemTheme : theme)

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY)
    const onChange = () => setSystemTheme(media.matches ? 'dark' : 'light')

    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  // Keep other tabs in step — the theme is a per-browser preference, not a
  // per-tab one.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return
      setThemeState(parseTheme(event.newValue))
    }

    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  const setPersonalThemeScope = useCallback(
    (scope: PersonalThemeScope | null) => {
      setPersonal(scope)
      if (scope) setSavedMode(scope.theme)
    },
    []
  )

  const setTheme = useCallback(
    (next: Theme) => {
      if (personal) {
        personal.select(next)
        return
      }
      // A choice made without a personal theme in reach applies at once.
      setSavedMode(null)
      setThemeState(next)
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next)
      } catch {
        // Storage is unavailable; the choice still applies for this session.
      }
    },
    [personal]
  )

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: forcedTheme ?? theme,
      resolvedTheme,
      systemTheme,
      setTheme,
      setOrganizationDefault,
      setPersonalThemeScope,
      themes: ['light', 'dark', 'system'],
    }),
    [
      theme,
      forcedTheme,
      resolvedTheme,
      systemTheme,
      setTheme,
      setOrganizationDefault,
      setPersonalThemeScope,
    ]
  )

  return <ThemeContext value={value}>{children}</ThemeContext>
}

/**
 * Applies an organization's default color mode for members who have never
 * picked one. Renders nothing; unmounting restores the platform default.
 */
export function OrganizationThemeDefault({ theme }: { theme: Theme }) {
  const { setOrganizationDefault } = useTheme()

  useEffect(() => {
    setOrganizationDefault(theme)
    return () => setOrganizationDefault(null)
  }, [theme, setOrganizationDefault])

  return null
}
