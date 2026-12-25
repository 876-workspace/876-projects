import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import tokens from './tokens.json'

const THEME_DIR = resolve(process.cwd(), 'src/design-system/theme')
const css = readFileSync(resolve(THEME_DIR, 'tokens.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  ''
)

function parseBlock(start: string, end?: string) {
  const from = css.indexOf(start)
  const block = css.slice(from, end ? css.indexOf(end) : undefined)
  const values = new Map<string, string>()
  for (const match of block.matchAll(/(--console-[a-z0-9-]+):\s*([^;]+);/g)) {
    values.set(match[1]!, match[2]!.replace(/\s+/g, ' ').trim())
  }
  return values
}

const light = parseBlock(':root {', '@media (min-width: 48rem)')
const desktop = parseBlock('@media (min-width: 48rem)', '.dark {')
const dark = parseBlock('.dark {')

type TokenEntry = {
  $value: string
  $extensions: {
    '876.console': { cssVar: string; dark?: string; desktop?: string }
  }
}

const entries = Object.values(tokens).flatMap((group) =>
  Object.values(group as Record<string, TokenEntry>)
)

describe('design tokens', () => {
  it.each(
    entries.map(
      (entry) => [entry.$extensions['876.console'].cssVar, entry] as const
    )
  )('%s matches tokens.css', (cssVar, entry) => {
    const meta = entry.$extensions['876.console']
    expect(light.get(cssVar)).toBe(entry.$value)
    expect(dark.get(cssVar)).toBe(meta.dark)
    expect(desktop.get(cssVar)).toBe(meta.desktop)
  })

  it('keeps dark surfaces lifting from frame to raised', () => {
    const lightness = (hex: string) => parseInt(hex.slice(1, 3), 16)
    const ladder = ['frame', 'card', 'raised', 'secondary'].map((name) =>
      lightness(dark.get(`--console-${name}`)!)
    )
    expect(ladder).toEqual([...ladder].sort((a, b) => a - b))
    expect(new Set(ladder).size).toBe(ladder.length)
  })

  it('gives every tone its fg, soft, line and tint in light and dark', () => {
    for (const tone of [
      'blue',
      'violet',
      'pink',
      'green',
      'amber',
      'teal',
      'slate',
    ]) {
      for (const step of ['', '-fg', '-soft', '-line', '-tint']) {
        const name = `--console-${tone}${step}`
        expect(light.get(name), name).toMatch(/^#[0-9a-f]{6}$/)
        expect(dark.get(name), name).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })
})
