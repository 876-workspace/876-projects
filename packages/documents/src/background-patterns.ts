import type { CSSProperties } from 'react'
import type { DocumentBackgroundPattern } from '@876/core/document-templates'

export type DrawnBackgroundPattern = Exclude<DocumentBackgroundPattern, 'none'>

/**
 * 876's own background artwork, drawn in code. Colour and opacity are baked
 * into the SVG so the same background works on the page and inside Chromium's
 * margin footer, which cannot see the page's CSS variables. Callers pass a
 * concrete hex colour (the template accent, else the brand accent).
 * Coordinates stay at one decimal place.
 */

type PatternArt =
  | { kind: 'tile'; width: number; height: number; body: string }
  | { kind: 'corner'; width: number; height: number; body: string }

const stroke = (width: number) =>
  `fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round"`

function concentric(
  cx: number,
  cy: number,
  radii: number[],
  strokeWidth: number
) {
  return radii
    .map(
      (r) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${stroke(strokeWidth)}/>`
    )
    .join('')
}

/**
 * Topographic rings around the top-right corner: each ring runs from the top
 * edge to the right edge, its radius nudged by a fixed sine so neighbouring
 * rings wander without crossing.
 */
function contourRings(size: number, count: number, spacing: number) {
  const steps = 15
  return Array.from({ length: count }, (_, ring) => {
    const base = spacing * (ring + 1)
    const points = Array.from({ length: steps + 1 }, (_, step) => {
      const angle = (Math.PI / 2) * (step / steps)
      const radius = base * (1 + 0.09 * Math.sin(3 * angle + ring * 0.9))
      const x = size - radius * Math.cos(angle)
      const y = radius * Math.sin(angle)
      return `${x.toFixed(1)} ${y.toFixed(1)}`
    })
    return `<path d="M${points.join('L')}" ${stroke(1.1)} stroke-linejoin="round"/>`
  }).join('')
}

// A fixed, hand-placed scatter so confetti renders identically every time.
const CONFETTI: Array<[number, number, number, 'bar' | 'dot']> = [
  [8, 10, 20, 'bar'],
  [34, 6, -35, 'dot'],
  [58, 18, 60, 'bar'],
  [72, 44, 0, 'dot'],
  [46, 38, -15, 'bar'],
  [18, 40, 75, 'dot'],
  [10, 66, -50, 'bar'],
  [38, 70, 30, 'dot'],
  [64, 70, 10, 'bar'],
  [26, 24, 0, 'dot'],
]

const ART: Record<DrawnBackgroundPattern, PatternArt> = {
  dots: {
    kind: 'tile',
    width: 16,
    height: 16,
    body: '<circle cx="8" cy="8" r="1.2" fill="currentColor"/>',
  },
  grid: {
    kind: 'tile',
    width: 24,
    height: 24,
    body: `<path d="M0 0.5H24M0.5 0V24" ${stroke(0.9)}/>`,
  },
  diagonal: {
    kind: 'tile',
    width: 12,
    height: 12,
    body: `<path d="M-3 3L3 -3M0 12L12 0M9 15L15 9" ${stroke(1.1)}/>`,
  },
  waves: {
    kind: 'tile',
    width: 48,
    height: 28,
    body: `<path d="M0 14Q12 8 24 14T48 14" ${stroke(1)}/>`,
  },
  mesh: {
    kind: 'tile',
    width: 20,
    height: 20,
    body: `<path d="M0 0L20 20M20 0L0 20" ${stroke(0.5)}/><circle cx="10" cy="10" r="1" fill="currentColor"/>`,
  },
  confetti: {
    kind: 'tile',
    width: 80,
    height: 80,
    body: CONFETTI.map(([x, y, angle, shape]) =>
      shape === 'bar'
        ? `<rect x="${x}" y="${y}" width="6" height="1.6" rx="0.8" fill="currentColor" transform="rotate(${angle} ${x + 3} ${y + 0.8})"/>`
        : `<circle cx="${x}" cy="${y}" r="1.4" fill="currentColor"/>`
    ).join(''),
  },
  arcs: {
    kind: 'corner',
    width: 240,
    height: 240,
    body: concentric(240, 0, [40, 70, 100, 130, 160, 190, 220], 1.2),
  },
  contours: {
    kind: 'corner',
    width: 260,
    height: 260,
    body: contourRings(260, 6, 36),
  },
}

/** The pattern's repeating tile (or corner piece) as a standalone SVG. */
export function backgroundPatternSvg(
  pattern: DrawnBackgroundPattern,
  color: string,
  opacity = 1
) {
  const art = ART[pattern]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${art.width}" height="${art.height}" viewBox="0 0 ${art.width} ${art.height}"><g color="${color}" opacity="${opacity}">${art.body}</g></svg>`
}

function patternBackground(
  pattern: DrawnBackgroundPattern,
  color: string,
  opacity: number
) {
  const art = ART[pattern]
  return {
    image: `url("data:image/svg+xml,${encodeURIComponent(backgroundPatternSvg(pattern, color, opacity))}")`,
    repeat: art.kind === 'tile' ? 'repeat' : 'no-repeat',
    position: art.kind === 'tile' ? '0 0' : 'right top',
    size: `${art.width}px ${art.height}px`,
  }
}

/** Background declarations for a page, header or footer; `null` for `none`. */
export function backgroundPatternStyle(
  pattern: DocumentBackgroundPattern,
  opacity: number,
  color: string
): CSSProperties | null {
  if (pattern === 'none') return null
  const background = patternBackground(pattern, color, opacity)
  return {
    backgroundImage: background.image,
    backgroundRepeat: background.repeat,
    backgroundPosition: background.position,
    backgroundSize: background.size,
  }
}

/** The same background as an inline CSS string, for Chromium margin templates. */
export function backgroundPatternCss(
  pattern: DocumentBackgroundPattern,
  opacity: number,
  color: string
): string {
  if (pattern === 'none') return ''
  const background = patternBackground(pattern, color, opacity)
  return `background-image:${background.image};background-repeat:${background.repeat};background-position:${background.position};background-size:${background.size}`
}
