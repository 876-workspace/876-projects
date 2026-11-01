import { readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Next refuses to serve any route when sibling folders use different names for
 * one dynamic segment, and `next build` does not report it: every request
 * returns 500 at runtime. Branches adding routes independently can cause this.
 */
const APP = resolve(import.meta.dirname)

function conflicts(dir: string): string[] {
  const folders = readdirSync(dir, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory()
  )
  const dynamic = folders
    .map((entry) => entry.name)
    .filter((name) => name.startsWith('['))
  return [
    ...(dynamic.length > 1
      ? [`${relative(APP, dir)}: ${dynamic.sort().join(', ')}`]
      : []),
    ...folders.flatMap((entry) => conflicts(join(dir, entry.name))),
  ]
}

describe('app routes', () => {
  it('uses one slug name per dynamic segment', () => {
    expect(conflicts(APP)).toEqual([])
  })
})
