import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'tokens.css'),
  'utf8'
)

function block(selector: RegExp): string {
  const start = css.search(selector)
  return css.slice(start, css.indexOf('\n}', start))
}

function value(source: string, name: string): string {
  const match = source.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
  if (!match) throw new Error(`Missing ${name}`)
  return match[1]
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const c = parseInt(hex.slice(index, index + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const modes = [
  { name: 'light', source: block(/^:root \{/m) },
  { name: 'dark', source: block(/^:root\[data-theme='dark'\]/m) },
]

describe('exhibit palette', () => {
  for (const mode of modes) {
    it(`keeps six distinct categories at 3:1 on every ${mode.name} surface`, () => {
      const surfaces = ['frame', 'card', 'surface'].map((name) =>
        value(mode.source, `--projects-${name}`)
      )
      const colors = [1, 2, 3, 4, 5, 6].map((n) =>
        value(mode.source, `--projects-exhibit-${n}`)
      )
      expect(new Set(colors).size).toBe(6)
      for (const color of colors) {
        for (const surface of surfaces) {
          expect(contrast(color, surface)).toBeGreaterThanOrEqual(3)
        }
      }
    })
  }

  it('leaves the shared chart greys alone', () => {
    const shared = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../../components/ui/styles.css'
      ),
      'utf8'
    )
    expect(shared).toContain('--chart-1: oklch(0.87 0 0);')
  })
})
