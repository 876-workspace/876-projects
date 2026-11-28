import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Guard for D06: Projects colours come from the 876 apps theme tokens only.
 * Fails on raw Tailwind palette colours, `dark:` colour overrides, hex colours
 * in a className or style, the retired 876 page classes, and any orange class.
 */

const SRC = resolve(process.cwd(), 'src')

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const COLOUR_UTILITY =
  'bg|text|border|border-[trblxy]|ring|ring-offset|fill|stroke|from|to|via|outline|divide|decoration|shadow|accent|caret|placeholder'

const RULES = [
  {
    name: 'raw palette colour',
    pattern: new RegExp(
      `(?<![\\w-])(?:${COLOUR_UTILITY})-(?:${PALETTE})-\\d{2,3}(?![\\w-])|--color-(?:${PALETTE})-\\d{2,3}`
    ),
  },
  {
    name: 'dark: colour override',
    pattern:
      /(?<![\w-])dark:(?:[a-z0-9[\]=_-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|decoration|shadow)-/,
  },
  {
    name: 'hex colour in a className or style',
    pattern:
      /-\[#[0-9a-fA-F]{3,8}\]|(?:className|style)=[^\n]*#[0-9a-fA-F]{3,8}\b/,
  },
  {
    name: 'legacy 876 page class',
    pattern:
      /(?<![\w-])876-(?:card|page-title|page-title-lg|section-title|eyebrow|header-row)(?![\w])/,
  },
  { name: 'orange class', pattern: /(?<![\w])[a-z]+(?:-[a-z]+)*-orange\b/ },
] as const

type RuleName = (typeof RULES)[number]['name']

/** Each entry names the file, the rule it may break, and why. */
const ALLOWED: ReadonlyArray<{ file: string; rule: RuleName; reason: string }> =
  []

function isScanned(path: string) {
  if (!/\.(ts|tsx)$/.test(path)) return false
  if (/\.test\.tsx?$/.test(path)) return false
  // Official third-party SVG brand logos define fixed vendor fill hex values.
  if (path.startsWith('components/ui/logos/')) return false
  // Image routes render outside the page and cannot read CSS variables.
  if (/(^|\/)(opengraph-image|twitter-image|icon|apple-icon)\.tsx?$/.test(path))
    return false
  return true
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    return entry.isDirectory() ? listFiles(full) : [full]
  })
}

/** The rules a piece of source breaks, as `line: rule: text`. */
function findRawColours(source: string, file = '') {
  const found: string[] = []
  source.split('\n').forEach((line, index) => {
    for (const rule of RULES) {
      if (!rule.pattern.test(line)) continue
      if (ALLOWED.some((a) => a.file === file && a.rule === rule.name)) continue
      found.push(`${index + 1}: ${rule.name}: ${line.trim()}`)
    }
  })
  return found
}

describe('no raw colours in Projects source', () => {
  it('finds none outside the allow-list', () => {
    const violations = listFiles(SRC)
      .map((full) => relative(SRC, full).split('\\').join('/'))
      .filter(isScanned)
      .flatMap((file) =>
        findRawColours(readFileSync(join(SRC, file), 'utf8'), file).map(
          (v) => `${file}:${v}`
        )
      )
    expect(violations).toEqual([])
  })

  it('keeps every allow-list entry needed', () => {
    for (const entry of ALLOWED) {
      const source = readFileSync(join(SRC, entry.file), 'utf8')
      const rule = RULES.find((r) => r.name === entry.rule)!
      expect(rule.pattern.test(source), entry.file).toBe(true)
      expect(entry.reason.length).toBeGreaterThan(0)
    }
  })

  it.each([
    ['<p className="text-emerald-600">', 'raw palette colour'],
    ["'bg-sky-500/10 ring-sky-500/20'", 'raw palette colour'],
    ['shadow-[0_0_0_3px_var(--color-rose-500)]', 'raw palette colour'],
    ['<p className="text-fg dark:text-fg-muted">', 'dark: colour override'],
    ['<div className="hover:dark:bg-muted/50">', 'dark: colour override'],
    [
      '<div className="dark:data-[variant=destructive]:focus:bg-destructive/20">',
      'dark: colour override',
    ],
    ['<div className="bg-[#ff0000]">', 'hex colour in a className or style'],
    [
      "<div style={{ color: '#123456' }}>",
      'hex colour in a className or style',
    ],
    ['<div className="876-card p-5">', 'legacy 876 page class'],
    ['<h1 className="876-page-title">', 'legacy 876 page class'],
    ["'876-header-row'", 'legacy 876 page class'],
    ['<span className="text-orange">', 'orange class'],
    ['<span className="bg-orange-soft">', 'orange class'],
  ])('flags %s', (source, rule) => {
    expect(findRawColours(source).join('\n')).toContain(rule)
  })

  it.each([
    '<p className="text-green-fg bg-green-soft border-green-line">',
    '<span className="bg-amber/70 text-blue ring-violet-line">',
    '<div className="ds-card p-card text-title">',
    '<p>Seven tones, no orange.</p>',
    "const href = '/orgs/876-labs'",
  ])('accepts %s', (source) => {
    expect(findRawColours(source)).toEqual([])
  })
})
