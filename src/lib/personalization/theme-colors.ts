import { contrastRatio as colorContrast } from '@876/projects/shared/core/lib/branding/index'
export { colorContrast }

type RGB = readonly [number, number, number]
type Mode = 'light' | 'dark'

function hexColor(value: string): RGB {
  const channel = (offset: number) =>
    Number.parseInt(value.slice(offset, offset + 2), 16)
  return [channel(1), channel(3), channel(5)]
}

function hex(value: RGB) {
  return (
    '#' +
    value
      .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
      .join('')
  )
}

function mix(a: RGB, b: RGB, ratio: number): RGB {
  const weight = (index: 0 | 1 | 2) => a[index] * (1 - ratio) + b[index] * ratio
  return [weight(0), weight(1), weight(2)]
}

/** Keep the selected solid color, but derive foreground and link tones with
 * readable contrast. Link contrast is measured against the most demanding
 * neutral plane of the standard light/dark card and input palette. */
export function personalThemeColors(value: string, mode: Mode) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return null
  const solid = hexColor(value)
  const black = '#000000',
    white = '#ffffff'
  const onAccent =
    colorContrast(black, value) >= colorContrast(white, value) ? black : white
  const linkBackground = mode === 'light' ? '#dfe2e6' : '#2f3236'
  const textTarget = mode === 'light' ? black : white
  let link = value
  for (
    let step = 0;
    step <= 100 && colorContrast(link, linkBackground) < 4.5;
    step += 1
  ) {
    link = hex(mix(solid, hexColor(textTarget), step / 100))
  }
  return {
    '--console-accent': value,
    '--console-accent-hover': hex(
      mix(solid, hexColor(onAccent === black ? white : black), 0.12)
    ),
    '--console-accent-fg': link,
    '--console-accent-soft': `color-mix(in srgb, ${value} 12%, var(--console-card))`,
    '--console-accent-line': `color-mix(in srgb, ${value} 33%, var(--console-card))`,
    '--console-on-accent': onAccent,
    '--console-focus': link,
  }
}
