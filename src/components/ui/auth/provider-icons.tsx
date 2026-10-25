import type { ComponentType, SVGProps } from 'react'

import { Apple } from '../logos/apple.js'
import { Google } from '../logos/google.js'
import { Microsoft } from '../logos/microsoft.js'
import type { SocialProvider } from './types.js'

export { Apple, Google, Microsoft }

export const MicrosoftOutlook = Microsoft

/**
 * Maps a social provider to its brand glyph. Providers without a dedicated
 * icon (e.g. GitHub) are absent here and fall back to a text label.
 */
export const PROVIDER_ICONS: Partial<
  Record<SocialProvider, ComponentType<SVGProps<SVGSVGElement>>>
> = {
  google: Google,
  apple: Apple,
  microsoft: Microsoft,
}
