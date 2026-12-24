/** @vitest-environment node */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as docsCatalogModule from '../docs-catalog.js'
import * as docsSetMenuModule from './docs-set-menu.js'

const here = dirname(fileURLToPath(import.meta.url))

describe('DocsSetView (server render & RSC boundary — D1)', () => {

  it('keeps DocsSetView as a Server Component that never calls non-component exports from "use client" modules', () => {
    // docsMenuLabel must live in non-client docs-catalog.ts and never be exported from docs-set-menu.tsx.
    expect(typeof docsCatalogModule.docsMenuLabel).toBe('function')
    expect('docsMenuLabel' in docsSetMenuModule).toBe(false)

    const setViewPath = resolve(here, 'docs-set-view.tsx')
    const setViewSrc = readFileSync(setViewPath, 'utf8')
    expect(setViewSrc).not.toMatch(/^\s*['"]use client['"]/m)

    const catalogSrc = readFileSync(resolve(here, '../docs-catalog.ts'), 'utf8')
    expect(catalogSrc).not.toMatch(/^\s*['"]use client['"]/m)

    // Every runtime named import from a local "use client" module must be a PascalCase component,
    // never a lowercase helper called directly on the server.
    const importRe =
      /^\s*import\s+(?!type\b)\{([^}]+)\}\s+from\s+['"](\.[^'"]+)['"]/gm
    for (const match of setViewSrc.matchAll(importRe)) {
      const names = match[1]!
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0 && !part.startsWith('type '))
        .map((part) => part.split(/\s+as\s+/)[0]!.trim())
      const specifier = match[2]!
      const targetTsx = resolve(here, specifier.replace(/\.js$/, '.tsx'))
      const targetTs = resolve(here, specifier.replace(/\.js$/, '.ts'))
      let targetSrc = ''
      try {
        targetSrc = readFileSync(targetTsx, 'utf8')
      } catch {
        targetSrc = readFileSync(targetTs, 'utf8')
      }
      if (!/^\s*['"]use client['"]/m.test(targetSrc)) continue
      for (const name of names) {
        expect(
          /^[A-Z]/.test(name),
          `Server component docs-set-view.tsx must not import non-component helper "${name}" from client module "${specifier}"`
        ).toBe(true)
      }
    }
  })
})
