/** Width class of the viewport: below 768, 768 to 1023, and 1024 and wider. */
export type SizeClass = 'compact' | 'medium' | 'expanded'

/** Whether the primary pointer is a finger or a precise pointer. */
export type InputModality = 'touch' | 'pointer'

/** Whether Console runs in a browser tab or as an installed app. */
export type DisplayMode = 'browser' | 'standalone'

/** `lite` drops blur and heavy effects for slow devices (D10). */
export type PerfTier = 'full' | 'lite'

/** What the server can guess before the first paint. */
export type InitialEnvironment = { size: SizeClass; input: InputModality }

/** Cookie that carries the last measured size class back to the server. */
export const ENV_SIZE_COOKIE = '876_env_size'

/** Reduce visual effects: `lite` (On), `full` (Off), absent for System. */
export const ENV_PERF_COOKIE = '876_perf'
export const PERF_TIERS_ENABLED = false

export const SIZE_CLASSES: readonly SizeClass[] = [
  'compact',
  'medium',
  'expanded',
]

export function isSizeClass(value: unknown): value is SizeClass {
  return (
    typeof value === 'string' &&
    (SIZE_CLASSES as readonly string[]).includes(value)
  )
}
