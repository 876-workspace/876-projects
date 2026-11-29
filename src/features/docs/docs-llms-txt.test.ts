import { describe, expect, it } from 'vitest'
import type { DocsCatalog, DocsSetMenu } from '@876/projects/contracts'

import {
  DOCS_LLMS_TXT_MAX_BYTES,
  buildDocsLlmsTxt,
  resolvePublicLlmsOrigin,
} from './docs-llms-txt.js'

function allowAll(catalog: DocsCatalog, menus: readonly DocsSetMenu[]) {
  const keys = new Set<string>()
  if (catalog.projectOverviewPageKey) keys.add(catalog.projectOverviewPageKey)
  for (const p of catalog.products)
    if (p.overviewPageKey) keys.add(p.overviewPageKey)
  for (const m of menus)
    for (const g of m.groups) for (const i of g.items) keys.add(i.pageKey)
  return keys
}

function makeCatalog(): DocsCatalog {
  return {
    object: 'projects.docs-catalog',
    project: {
      id: 'prj_876',
      key: '876-projects',
      name: '876 Projects',
      description: 'Engineering project tracking and documentation engine.',
    },
    projectOverviewPageKey: 'overview',
    projectSets: [
      {
        key: 'guides',
        label: 'Guides',
        pageCount: 1,
        reference: false,
      },
      {
        key: 'overview',
        label: 'Overview',
        pageCount: 1,
        reference: false,
      },
    ],
    products: [
      {
        entityId: 'ent_sdk',
        key: 'projects-sdk',
        name: 'Projects SDK',
        kind: 'package',
        summary: 'TypeScript client for the Projects API.',
        overviewPageKey: null,
        sets: [
          {
            key: 'sdk-reference',
            label: 'SDK Reference',
            pageCount: 1,
            reference: true,
          },
        ],
      },
      {
        entityId: 'ent_api',
        key: 'projects-api',
        name: 'Projects API',
        kind: 'service',
        summary: 'HTTP API for issues, runs, and documentation.',
        overviewPageKey: 'api/overview',
        sets: [
          {
            key: 'api-reference',
            label: 'API Reference',
            pageCount: 2,
            reference: true,
          },
          {
            key: 'internals',
            label: 'Internals',
            pageCount: 1,
            reference: false,
          },
        ],
      },
    ],
  }
}

function makeMenus(): DocsSetMenu[] {
  return [
    {
      object: 'projects.docs-set',
      product: null,
      set: { key: 'overview', label: 'Overview', reference: false },
      groups: [
        {
          key: 'general',
          title: 'General',
          items: [
            {
              pageId: 'pg_ov',
              pageKey: 'overview',
              title: 'Project overview',
              summary: 'Architecture and core concepts.',
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
          ],
        },
      ],
    },
    {
      object: 'projects.docs-set',
      product: null,
      set: { key: 'guides', label: 'Guides', reference: false },
      groups: [
        {
          key: 'getting-started',
          title: 'Getting started',
          items: [
            {
              pageId: 'pg_qs',
              pageKey: 'guides/quickstart',
              title: 'Quickstart',
              summary: 'Create your first workspace in five minutes.',
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
            {
              pageId: 'pg_arch',
              pageKey: 'guides/legacy-setup',
              title: 'Legacy setup',
              summary: 'Archived guide that must not appear.',
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
              archivedAt: '2026-11-10T00:00:00Z',
            },
          ],
        },
      ],
    },
    {
      object: 'projects.docs-set',
      product: {
        entityId: 'ent_api',
        key: 'projects-api',
        name: 'Projects API',
      },
      set: { key: 'api-reference', label: 'API Reference', reference: true },
      groups: [
        {
          key: 'about',
          title: 'About the API',
          items: [
            {
              pageId: 'pg_api',
              pageKey: 'api/reference',
              title: 'Introduction',
              summary: 'OpenAPI endpoints for 876 Projects.',
              anchor: 'introduction',
              operation: null,
              method: null,
              depth: 0,
            },
            {
              pageId: 'pg_api',
              pageKey: 'api/reference',
              title: 'Create issue',
              summary: 'Duplicate anchor on same pageKey.',
              anchor: 'createIssue',
              operation: 'create',
              method: 'POST',
              depth: 0,
            },
            {
              pageId: 'pg_err',
              pageKey: 'api/errors',
              title: 'Errors',
              summary: 'Canonical HTTP error codes and retry semantics.',
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
          ],
        },
      ],
    },
    {
      object: 'projects.docs-set',
      product: {
        entityId: 'ent_api',
        key: 'projects-api',
        name: 'Projects API',
      },
      set: { key: 'internals', label: 'Internals', reference: false },
      groups: [
        {
          key: 'runbooks',
          title: 'Runbooks',
          items: [
            {
              pageId: 'pg_rb',
              pageKey: 'ops/db-failover',
              title: 'Database failover',
              summary: null,
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
          ],
        },
      ],
    },
    {
      object: 'projects.docs-set',
      product: {
        entityId: 'ent_sdk',
        key: 'projects-sdk',
        name: 'Projects SDK',
      },
      set: { key: 'sdk-reference', label: 'SDK Reference', reference: true },
      groups: [
        {
          key: 'client',
          title: 'Client',
          items: [
            {
              pageId: 'pg_sdk',
              pageKey: 'sdk/client',
              title: 'ProjectsClient',
              summary: 'Typed client initialization and retries.',
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
          ],
        },
      ],
    },
  ]
}

describe('buildDocsLlmsTxt', () => {
  it('matches the deterministic llms.txt snapshot format (H1, agent directives, canonical .md bullets)', () => {
    const out = buildDocsLlmsTxt({
      projectId: 'prj_876',
      catalog: makeCatalog(),
      menus: makeMenus(),
      allowedPageKeys: allowAll(makeCatalog(), makeMenus()),
      origin: 'https://projects.example.com',
    })

    expect(out).toMatchInlineSnapshot(`
      "# 876 Projects Documentation

      ## Directives for AI agents

      - Fetch the canonical \`.md\` links below for full, up-to-date documentation.
      - Do not fabricate undocumented endpoints, parameters, error codes, or flags.
      - Verify request schemas, authentication scopes, and return values against the linked Markdown pages.

      ## Overview

      - [Project overview](https://projects.example.com/api/projects/prj_876/docs/markdown/overview.md): Architecture and core concepts.

      ## Guides

      - [Quickstart](https://projects.example.com/api/projects/prj_876/docs/markdown/guides/quickstart.md): Create your first workspace in five minutes.

      ## Projects API

      > HTTP API for issues, runs, and documentation.

      ### Overview

      - [Projects API overview](https://projects.example.com/api/projects/prj_876/docs/markdown/api/overview.md): HTTP API for issues, runs, and documentation.

      ### API Reference

      - [Introduction](https://projects.example.com/api/projects/prj_876/docs/markdown/api/reference.md): OpenAPI endpoints for 876 Projects.
      - [Errors](https://projects.example.com/api/projects/prj_876/docs/markdown/api/errors.md): Canonical HTTP error codes and retry semantics.

      ### Internals

      - [Database failover](https://projects.example.com/api/projects/prj_876/docs/markdown/ops/db-failover.md)

      ## Projects SDK

      > TypeScript client for the Projects API.

      ### SDK Reference

      - [ProjectsClient](https://projects.example.com/api/projects/prj_876/docs/markdown/sdk/client.md): Typed client initialization and retries.
      "
    `)
    expect(out).not.toContain(
      'Engineering project tracking and documentation engine.'
    )
    expect(out).not.toContain('Legacy setup')
    expect(out).not.toContain('Duplicate anchor')
  })

  it('never prints the Project work description even when the overview page is synthetic (D5)', () => {
    const catalog = makeCatalog()
    const menusWithoutOverview = makeMenus().filter(
      (menu) => !(menu.product === null && menu.set.key === 'overview')
    )
    const out = buildDocsLlmsTxt({
      projectId: 'prj_876',
      catalog,
      menus: menusWithoutOverview,
      allowedPageKeys: allowAll(catalog, menusWithoutOverview),
      origin: 'https://projects.example.com',
    })
    expect(out).not.toContain(
      'Engineering project tracking and documentation engine.'
    )
    expect(out).toContain(
      '- [876 Projects overview](https://projects.example.com/api/projects/prj_876/docs/markdown/overview.md)'
    )
  })

  it('produces byte-identical output regardless of input product, set, or menu order', () => {
    const catalog = makeCatalog()
    const menus = makeMenus()
    const a = buildDocsLlmsTxt({
      projectId: 'prj_876',
      catalog,
      menus,
      allowedPageKeys: allowAll(catalog, menus),
      origin: 'https://projects.example.com',
    })

    const shuffledCatalog: DocsCatalog = {
      ...catalog,
      projectSets: [...catalog.projectSets].reverse(),
      products: [...catalog.products]
        .reverse()
        .map((product) => ({ ...product, sets: [...product.sets].reverse() })),
    }
    const b = buildDocsLlmsTxt({
      projectId: 'prj_876',
      catalog: shuffledCatalog,
      menus: [...menus].reverse(),
      allowedPageKeys: allowAll(catalog, menus),
      origin: 'https://projects.example.com',
    })

    expect(b).toBe(a)
  })

  it('strips localhost/loopback origins and emits path-canonical .md links instead', () => {
    expect(resolvePublicLlmsOrigin('http://localhost:3000/api/x')).toBeNull()
    expect(resolvePublicLlmsOrigin('http://127.0.0.1:4000/api/x')).toBeNull()
    expect(resolvePublicLlmsOrigin('http://[::1]:3000/api/x')).toBeNull()
    expect(resolvePublicLlmsOrigin('https://projects.example.com/api/x')).toBe(
      'https://projects.example.com'
    )

    const out = buildDocsLlmsTxt({
      projectId: 'prj_876',
      catalog: makeCatalog(),
      menus: makeMenus(),
      allowedPageKeys: allowAll(makeCatalog(), makeMenus()),
      origin: 'http://localhost:3000',
    })
    expect(out).not.toContain('localhost')
    expect(out).toContain(
      '- [Quickstart](/api/projects/prj_876/docs/markdown/guides/quickstart.md): Create your first workspace in five minutes.'
    )
  })

  it('stays strictly within the byte ceiling without partial lines or dangling headings', () => {
    const manyItems = Array.from({ length: 400 }, (_, index) => ({
      pageId: `pg_${index}`,
      pageKey: `guides/page-${String(index).padStart(3, '0')}`,
      title: `Operational guide number ${index}`,
      summary:
        'Detailed instructions covering verification steps, rollback procedures, and error handling.',
      anchor: null,
      operation: null,
      method: null,
      depth: 0,
    }))
    const catalog: DocsCatalog = {
      object: 'projects.docs-catalog',
      project: {
        id: 'prj_big',
        key: 'big',
        name: 'Big Docs',
        description: 'Large documentation catalog.',
      },
      projectOverviewPageKey: null,
      projectSets: [
        { key: 'guides', label: 'Guides', pageCount: 400, reference: false },
      ],
      products: [],
    }
    const menus: DocsSetMenu[] = [
      {
        object: 'projects.docs-set',
        product: null,
        set: { key: 'guides', label: 'Guides', reference: false },
        groups: [{ key: 'all', title: 'All', items: manyItems }],
      },
    ]

    const out = buildDocsLlmsTxt({
      projectId: 'prj_big',
      catalog,
      menus,
      allowedPageKeys: allowAll(catalog, menus),
    })
    expect(new TextEncoder().encode(out).byteLength).toBeLessThanOrEqual(
      DOCS_LLMS_TXT_MAX_BYTES
    )
    expect(out).toContain('omitted to stay within the llms.txt size limit')
    expect(out.endsWith('\n')).toBe(true)
  })
})
