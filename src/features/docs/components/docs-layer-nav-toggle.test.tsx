/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import {
  apiSet,
  catalogFixture,
  guidesSet,
  menuFixture,
} from '../docs-catalog-fixtures.js'
import type { DocsTab } from '../docs-catalog.js'
import { DOCS_LAYER_MODE_STORAGE_KEY } from '../docs-layers.js'
import { MarkdocContent } from '../markdoc/index.js'
import { DocsDetail } from './docs-detail.js'
import { DocsLayerProvider, setDocsLayerMode } from './docs-layer-context.js'
import { DocsLayerNav } from './docs-layer-nav.js'
import { DocsLayerToggle } from './docs-layer-toggle.js'
import { DocsProjectBlock } from './docs-project-block.js'
import { DocsReaderHeader } from './docs-reader-header.js'
import { DocsSetMenuNav } from './docs-set-menu.js'

vi.mock('./docs-page-actions.js', () => ({
  DocsPageActions: () => null,
}))

const base = '/projects/prj_1/docs'

const FOUR_LAYER_SETS: DocsTab[] = [
  { key: 'overview', label: 'Overview', href: `${base}/sets/overview` },
  { key: 'guides', label: 'Guides', href: `${base}/sets/guides` },
  {
    key: 'api-reference',
    label: 'API reference',
    href: `${base}/sets/api-reference`,
  },
  {
    key: 'sdk-reference',
    label: 'SDK reference',
    href: `${base}/sets/sdk-reference`,
  },
  { key: 'internals', label: 'Internals', href: `${base}/sets/internals` },
  {
    key: 'configuration',
    label: 'Configuration',
    href: `${base}/sets/configuration`,
  },
  { key: 'metrics', label: 'Metrics', href: `${base}/sets/metrics` },
]

function resetBrowserState(path = '/projects/prj_1/docs/api/customers') {
  window.localStorage.clear()
  window.history.replaceState(null, '', path)
}

beforeEach(() => {
  resetBrowserState()
})

afterEach(() => {
  cleanup()
  resetBrowserState()
  vi.restoreAllMocks()
})

describe('DocsLayerNav & DocsSetMenuNav (four layers in left nav)', () => {
  it('groups left nav into Guides, Reference, Operations in Using it mode and hides Internals', () => {
    render(
      <DocsSetMenuNav
        menu={menuFixture()}
        base={base}
        activePageId="pg_issues"
        sets={FOUR_LAYER_SETS}
      />
    )
    const layerNav = screen.getByRole('navigation', {
      name: 'Documentation layers',
    })
    const headings = [
      ...layerNav.querySelectorAll('[data-docs-layer-heading]'),
    ].map((el) => el.textContent)
    expect(headings).toEqual(['Guides', 'Reference', 'Operations'])
    expect(within(layerNav).queryByText('Internals')).toBeNull()
    expect(
      within(layerNav).getByRole('link', { name: 'API reference' })
    ).toHaveAttribute('aria-current', 'page')
  })

  it('reveals the Internals layer in left nav when How it is built mode is active and preserves ?view=built on links', () => {
    resetBrowserState('/projects/prj_1/docs/api/customers?view=built')
    render(
      <DocsLayerNav sets={FOUR_LAYER_SETS} currentSetKey="api-reference" />
    )
    const layerNav = screen.getByRole('navigation', {
      name: 'Documentation layers',
    })
    const headings = [
      ...layerNav.querySelectorAll('[data-docs-layer-heading]'),
    ].map((el) => el.textContent)
    expect(headings).toEqual([
      'Guides',
      'Reference',
      'Internals',
      'Operations',
    ])
    expect(
      within(layerNav).getByRole('link', { name: 'Internals' })
    ).toHaveAttribute('href', `${base}/sets/internals?view=built`)
    expect(
      within(layerNav).getByRole('link', { name: 'Configuration' })
    ).toHaveAttribute('href', `${base}/sets/configuration?view=built`)
  })

  it('keeps Internals visible in left nav when the viewer opened an Internals set directly', () => {
    render(<DocsLayerNav sets={FOUR_LAYER_SETS} currentSetKey="internals" />)
    const layerNav = screen.getByRole('navigation', {
      name: 'Documentation layers',
    })
    expect(
      within(layerNav).getByRole('link', { name: 'Internals' })
    ).toHaveAttribute('aria-current', 'page')
  })
})

describe('DocsLayerToggle ("Using it / How it\'s built")', () => {
  it('renders an accessible button group with aria-pressed and keyboard navigation', () => {
    render(<DocsLayerToggle />)
    const group = screen.getByRole('group', {
      name: 'Documentation detail level',
    })
    const usingBtn = within(group).getByRole('button', { name: 'Using it' })
    const builtBtn = within(group).getByRole('button', {
      name: "How it's built",
    })

    expect(usingBtn).toHaveAttribute('type', 'button')
    expect(builtBtn).toHaveAttribute('type', 'button')
    expect(usingBtn).toHaveAttribute('aria-pressed', 'true')
    expect(builtBtn).toHaveAttribute('aria-pressed', 'false')

    usingBtn.focus()
    expect(usingBtn).toHaveFocus()
    fireEvent.keyDown(usingBtn, { key: 'ArrowRight' })
    expect(builtBtn).toHaveFocus()
    fireEvent.keyDown(builtBtn, { key: 'ArrowRight' })
    expect(usingBtn).toHaveFocus()
    fireEvent.keyDown(usingBtn, { key: 'ArrowLeft' })
    expect(builtBtn).toHaveFocus()
    fireEvent.keyDown(builtBtn, { key: 'ArrowLeft' })
    expect(usingBtn).toHaveFocus()
  })

  it('server-renders data-layer-mode="built", Internals nav, and open under-the-hood when DocsLayerProvider initialMode="built" (F02)', () => {
    const markdoc = [
      '{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}',
      'Acquires an organization sequence lock.',
      '{% /under-the-hood %}',
    ].join('\n')

    const builtHtml = renderToStaticMarkup(
      <DocsLayerProvider initialMode="built">
        <DocsReaderHeader
          base={base}
          projectName="PROJ"
          product={null}
          current={{ key: 'api-reference', label: 'API reference' }}
          sets={FOUR_LAYER_SETS}
          canMaintain={false}
        />
        <MarkdocContent markdown={markdoc} docsBase={base} />
      </DocsLayerProvider>
    )

    expect(builtHtml).toContain('data-layer-mode="built"')
    expect(builtHtml).toContain('Internals')
    expect(builtHtml).toMatch(/<details[^>]*\bopen=""[^>]*data-layer-state="open"/)

    const usingHtml = renderToStaticMarkup(
      <DocsLayerProvider initialMode="using">
        <DocsReaderHeader
          base={base}
          projectName="PROJ"
          product={null}
          current={{ key: 'api-reference', label: 'API reference' }}
          sets={FOUR_LAYER_SETS}
          canMaintain={false}
        />
        <MarkdocContent markdown={markdoc} docsBase={base} />
      </DocsLayerProvider>
    )

    expect(usingHtml).toContain('data-layer-mode="using"')
    expect(usingHtml).toContain('data-layer-state="collapsed"')
    expect(usingHtml).not.toMatch(/<details[^>]*\bopen=""/)
  })

  it('persists mode to localStorage and URL ?view=built via replaceState (no history push), keeping other query params and hash', () => {
    resetBrowserState('/projects/prj_1/docs/api/customers?lang=ts#create')
    const replaceSpy = vi.spyOn(window.history, 'replaceState')
    const pushSpy = vi.spyOn(window.history, 'pushState')

    render(<DocsLayerToggle />)
    const builtBtn = screen.getByRole('button', { name: "How it's built" })
    const usingBtn = screen.getByRole('button', { name: 'Using it' })

    fireEvent.click(builtBtn)
    expect(builtBtn).toHaveAttribute('aria-pressed', 'true')
    expect(usingBtn).toHaveAttribute('aria-pressed', 'false')
    expect(window.localStorage.getItem(DOCS_LAYER_MODE_STORAGE_KEY)).toBe(
      'built'
    )
    expect(window.location.search).toBe('?lang=ts&view=built')
    expect(window.location.hash).toBe('#create')
    expect(replaceSpy).toHaveBeenCalled()
    expect(pushSpy).not.toHaveBeenCalled()

    fireEvent.click(usingBtn)
    expect(usingBtn).toHaveAttribute('aria-pressed', 'true')
    expect(builtBtn).toHaveAttribute('aria-pressed', 'false')
    expect(window.localStorage.getItem(DOCS_LAYER_MODE_STORAGE_KEY)).toBe(
      'using'
    )
    expect(window.location.search).toBe('?lang=ts')
    expect(window.location.hash).toBe('#create')
    expect(pushSpy).not.toHaveBeenCalled()
  })

  it('honours ?view=built from the URL even if localStorage previously stored using', () => {
    window.localStorage.setItem(DOCS_LAYER_MODE_STORAGE_KEY, 'using')
    window.history.replaceState(
      null,
      '',
      '/projects/prj_1/docs/api/customers?view=built'
    )

    render(<DocsLayerToggle />)
    expect(
      screen.getByRole('button', { name: "How it's built" })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Using it' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('syncs DocsReaderHeader set switcher, DocsLayerNav, DocsProjectBlock, DocsHowItsBuilt, {% under-the-hood %}, and {% source %} live when toggled', () => {
    const internalsSet = {
      key: 'internals' as const,
      label: 'Internals',
      pageCount: 2,
      reference: false,
    }
    const catalog = catalogFixture({
      projectSets: [guidesSet, apiSet, internalsSet],
    })
    const ruleDetail = {
      object: 'projects.docs-page-detail',
      placement: null,
      approval: {
        awaiting: false,
        since: null,
        approvedBy: null,
        approvedAt: null,
      },
      page: {
        object: 'projects.docs-page',
        id: 'p_rule',
        tenantId: 't',
        projectId: 'prj_1',
        key: 'rules/late-fees',
        title: 'Late fees',
        summary: 'Overdue invoices gain a late fee.',
        entityId: null,
        mode: 'reference',
        audience: 'developer',
        visibility: 'internal',
        lifecycle: 'active',
        parentPageId: null,
        navigationOrder: null,
        publishedRevisionId: 'rev_1',
        structureVersion: 1,
        createdAt: 1,
        updatedAt: 1_700_000_000,
        unitKind: 'business-rule',
        unitKey: 'business-rule:apps/api/late-fees',
        unitStatus: 'verified',
      },
      sections: [
        {
          object: 'projects.docs-section',
          id: 'sec_fields',
          tenantId: 't',
          projectId: 'prj_1',
          pageId: 'p_rule',
          key: 'fields',
          title: 'Structured fields',
          order: 0,
          owner: 'authored',
          bodyMarkdown: `\`\`\`json\n${JSON.stringify({
            rule: 'A 5 percent fee applies 30 days after due date.',
            enforcedAt: ['apps/api/src/late-fees.ts#applyLateFee'],
          })}\n\`\`\``,
          sourceFingerprint: null,
          verifiedRevision: null,
          verifiedAt: null,
          visibility: 'internal',
          version: 1,
          createdAt: 1,
          updatedAt: 1,
        } as DocsSection,
      ],
      parents: [],
    } as unknown as DocsPageDetail

    const markdoc = [
      '{% source path="apps/api/src/invoices/reminders.ts" symbol="sendReminder" line=18 role="enforcer" /%}',
      '',
      '{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}',
      'Acquires an organization sequence lock.',
      '{% /under-the-hood %}',
    ].join('\n')

    const { container } = render(
      <div>
        <DocsReaderHeader
          base={base}
          projectName="PROJ"
          product={null}
          current={{ key: 'api-reference', label: 'API reference' }}
          sets={FOUR_LAYER_SETS}
          canMaintain={false}
        />
        <DocsLayerNav sets={FOUR_LAYER_SETS} currentSetKey="api-reference" />
        <DocsProjectBlock catalog={catalog} base={base} />
        <DocsDetail detail={ruleDetail} />
        <MarkdocContent markdown={markdoc} docsBase={base} />
      </div>
    )

    const howItsBuilt = screen.getByTestId('docs-how-its-built')
    const sourceDetails = container.querySelector(
      'details[data-markdoc-tag="source"]'
    )!
    const underTheHoodDetails = container.querySelector(
      '[data-markdoc-tag="under-the-hood"] details'
    )!

    // Default "Using it" mode: collapsed disclosures and Internals hidden
    expect(howItsBuilt).not.toHaveAttribute('open')
    expect(sourceDetails).not.toHaveAttribute('open')
    expect(underTheHoodDetails).not.toHaveAttribute('open')
    expect(
      within(screen.getByRole('list', { name: 'Publications' })).queryByRole(
        'link',
        { name: 'Internals' }
      )
    ).toBeNull()
    expect(
      within(
        screen.getByRole('navigation', { name: 'Documentation layers' })
      ).queryByRole('link', { name: 'Internals' })
    ).toBeNull()
    expect(
      container.querySelector('[data-docs-layer="internals"]')
    ).toBeNull()

    // Switch to "How it's built": all technical disclosures open & Internals appear
    fireEvent.click(screen.getByRole('button', { name: "How it's built" }))
    expect(howItsBuilt).toHaveAttribute('open')
    expect(sourceDetails).toHaveAttribute('open')
    expect(underTheHoodDetails).toHaveAttribute('open')
    expect(
      within(screen.getByRole('list', { name: 'Publications' })).getByRole('link', {
        name: 'Internals',
      })
    ).toHaveAttribute('href', `${base}/sets/internals?view=built`)
    expect(
      within(
        screen.getByRole('navigation', { name: 'Documentation layers' })
      ).getByRole('link', { name: 'Internals' })
    ).toBeInTheDocument()
    expect(
      container.querySelector('[data-docs-layer="internals"]')
    ).not.toBeNull()

    // Switch back to "Using it" programmatically or via button: collapses again
    act(() => {
      setDocsLayerMode('using')
    })
    expect(howItsBuilt).not.toHaveAttribute('open')
    expect(sourceDetails).not.toHaveAttribute('open')
    expect(underTheHoodDetails).not.toHaveAttribute('open')
  })
})
