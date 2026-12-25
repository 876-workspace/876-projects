/**
 * The page background behind every surface: `--console-frame` in
 * `design-system/theme/tokens.css`. These copies exist for what cannot read a
 * stylesheet: the pre-paint style and script, the viewport and the manifest.
 *
 * A plain module, not a client one, so server components get the strings
 * themselves (see `theme-storage.ts`).
 */
export const PAGE_BACKGROUND_LIGHT = '#eef0f2'
export const PAGE_BACKGROUND_DARK = '#111214'

/**
 * Where the signed-in person's theme leaves its page background for the next
 * load, as `{"light":"#…","dark":"#…"}`: what to paint under each theme.
 */
export const PAGE_BACKGROUND_STORAGE_KEY = '876:page-background'

export function savePageBackground(mode: 'light' | 'dark' | 'system'): void {
  try {
    localStorage.setItem(
      PAGE_BACKGROUND_STORAGE_KEY,
      JSON.stringify({
        light: mode === 'dark' ? PAGE_BACKGROUND_DARK : PAGE_BACKGROUND_LIGHT,
        dark: mode === 'light' ? PAGE_BACKGROUND_LIGHT : PAGE_BACKGROUND_DARK,
      })
    )
  } catch {
    // Storage is unavailable; the next load paints the standard background.
  }
}

export function forgetPageBackground(): void {
  try {
    localStorage.removeItem(PAGE_BACKGROUND_STORAGE_KEY)
  } catch {
    // Storage is unavailable, so nothing was saved.
  }
}
