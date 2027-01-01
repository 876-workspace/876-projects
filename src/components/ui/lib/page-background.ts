/**
 * The page background behind every surface: `--console-frame` in
 * `design-system/theme/tokens.css`. These copies exist for what cannot read a
 * stylesheet: the pre-paint style and script, the viewport and the manifest.
 *
 * A plain module, not a client one, so server components get the strings
 * themselves (see `theme-storage.ts`).
 */
export const PAGE_BACKGROUND_LIGHT = '#f3f5fa'
export const PAGE_BACKGROUND_DARK = '#111214'

/**
 * Where the signed-in person's theme is left for the next load, as
 * `{"mode":"dark","light":"#…","dark":"#…"}`: the saved mode, which the first
 * paint starts from, and the page background to paint under each theme.
 */
export const PAGE_BACKGROUND_STORAGE_KEY = '876:page-background'

export function savePageBackground(mode: 'light' | 'dark' | 'system'): void {
  try {
    localStorage.setItem(
      PAGE_BACKGROUND_STORAGE_KEY,
      JSON.stringify({
        mode,
        light: mode === 'dark' ? PAGE_BACKGROUND_DARK : PAGE_BACKGROUND_LIGHT,
        dark: mode === 'light' ? PAGE_BACKGROUND_LIGHT : PAGE_BACKGROUND_DARK,
      })
    )
  } catch {
    // Storage is unavailable; the next load paints the standard background.
  }
}

/** The saved mode left on this device, or null when there is none to trust. */
export function readSavedThemeMode(): 'light' | 'dark' | 'system' | null {
  try {
    const saved = JSON.parse(
      localStorage.getItem(PAGE_BACKGROUND_STORAGE_KEY) ?? 'null'
    ) as { mode?: unknown } | null
    const mode = saved?.mode
    return mode === 'light' || mode === 'dark' || mode === 'system'
      ? mode
      : null
  } catch {
    return null
  }
}

export function forgetPageBackground(): void {
  try {
    localStorage.removeItem(PAGE_BACKGROUND_STORAGE_KEY)
  } catch {
    // Storage is unavailable, so nothing was saved.
  }
}
