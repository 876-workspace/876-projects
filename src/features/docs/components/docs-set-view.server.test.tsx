/** @vitest-environment node */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  catalogFixture,
  guidesSet,
  menuFixture,
} from '../docs-catalog-fixtures.js'
import * as docsCatalogModule from '../docs-catalog.js'
import * as docsSetMenuModule from './docs-set-menu.js'
import { DocsSetView } from './docs-set-view.js'

const here = dirname(fileURLToPath(import.meta.url))
const base = '/projects/prj_1/docs'

describe('DocsSetView (server render & RSC boundary — D1)', () => {
  it('renders a product doc set and a project doc set on the server with renderToStaticMarkup', () => {
    const productMenu = menuFixture()
    productMenu.groups[0]!.items[1] = {
      ...productMenu.groups[0]!.items[1]!,
      title: 'POST /v1/issues',
      label: 'Create an Issue',
    }

    const productHtml = renderToStaticMarkup(
      <DocsSetView
        catalog={catalogFixture()}
        menu={productMenu}
        base={base}
        canMaintain={false}
      />
    )
    expect(productHtml).toContain('<h1')
    expect(productHtml).toContain('API reference')
    expect(productHtml).toContain('Create an Issue')
    expect(productHtml).toContain(`${base}/projects-api/issues#issues-create`)
    expect(productHtml).toContain('An Issue.')
    expect(productHtml).not.toContain('POST /v1/issues')
    expect(productHtml).not.toContain(`${base}/maintain`)

    const projectMenu = menuFixture({
      product: null,
      set: { key: 'guides', label: 'Guides', reference: false },
      groups: [
        {
          key: 'general',
          title: 'General',
          items: [
            {
              pageId: 'pg_intro',
              pageKey: 'getting-started',
              title: 'Getting started',
              summary: 'First steps.',
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
          ],
        },
      ],
    })
    const projectHtml = renderToStaticMarkup(
      <DocsSetView
        catalog={catalogFixture({ products: [], projectSets: [guidesSet] })}
        menu={projectMenu}
        base={base}
        canMaintain
      />
    )
    expect(projectHtml).toContain('Guides')
    expect(projectHtml).toContain('Getting started')
    expect(projectHtml).toContain(`${base}/getting-started`)
    expect(projectHtml).toContain(`${base}/maintain`)
  })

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
