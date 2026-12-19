import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * D09: adaptive components carry structure and behaviour; every visual value
 * is a token. Tailwind arbitrary values with a length (`rounded-[22px]`,
 * `top-[3.5rem]`) are not allowed in `design-system/adaptive/**`; use a token
 * (`rounded-(--console-overlay-radius)`) or a `.ds-*` recipe.
 */
const root = __dirname
const ARBITRARY_LENGTH =
  /[a-z0-9:-]*[a-z0-9]-\[[^\]\s]*\d(?:px|rem|em|vh|vw|dvh|svh|%)[^\]\s]*\]/g

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name))
      return []
    return [path]
  })
}

describe('design-system/adaptive', () => {
  it('recognises an arbitrary length', () => {
    expect('rounded-[22px] top-[3.5rem]'.match(ARBITRARY_LENGTH)).toEqual([
      'rounded-[22px]',
      'top-[3.5rem]',
    ])
    expect(
      'rounded-(--console-overlay-radius)'.match(ARBITRARY_LENGTH)
    ).toBeNull()
  })

  it('uses tokens, not arbitrary lengths', () => {
    const offenders = sourceFiles(root).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(ARBITRARY_LENGTH)].map(
        (match) => `${relative(root, file)}: ${match[0]}`
      )
    )
    expect(offenders).toEqual([])
  })
})
