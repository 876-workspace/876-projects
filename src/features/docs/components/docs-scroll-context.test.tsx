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
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsSection } from '@876/projects/contracts'

import { menuFixture } from '../docs-catalog-fixtures.js'
import {
  DOCS_CODE_LANGUAGE_STORAGE_KEY,
  DocsCodePanel,
  DocsFollowingCodePanel,
} from './docs-code-panel.js'
import { DocsPageActions } from './docs-page-actions.js'
import { DocsReference } from './docs-reference.js'
import {
  DocsScrollProvider,
  DocsScrollSection,
  SCROLL_SPY_CLICK_LOCK_MS,
  SCROLL_SPY_FALLBACK_TOP,
  SCROLL_SPY_ROOT_MARGIN,
  SCROLL_SPY_THRESHOLD,
  SCROLL_SPY_TOP_OF_PAGE,
  continuousSectionHref,
  docsScrollBehavior,
  isSpyLocked,
  panelExamplesFor,
  pickActiveSection,
  replaceDocsUrl,
  useDocsScroll,
} from './docs-scroll-context.js'
import { DocsSetMenuNav } from './docs-set-menu.js'
import { DocsShell } from './docs-shell.js'
import { DocsTocNav } from './docs-toc.js'

type MockIOInstance = {
  callback: IntersectionObserverCallback
  options: IntersectionObserverInit | undefined
  elements: Set<Element>
  trigger: (
    entries: Array<{ target: Element; isIntersecting: boolean }>
  ) => void
}

const ioInstances: MockIOInstance[] = []

function installMockIO() {
  ioInstances.length = 0
  class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null
    readonly rootMargin: string
    readonly thresholds: ReadonlyArray<number>
    private instance: MockIOInstance

    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ) {
      this.rootMargin = options?.rootMargin ?? ''
      this.thresholds = Array.isArray(options?.threshold)
        ? options.threshold
        : options?.threshold !== undefined
          ? [options.threshold]
          : []
      this.instance = {
        callback,
        options,
        elements: new Set(),
        trigger: (items) => {
          callback(
            items.map(
              (item) =>
                ({
                  target: item.target,
                  isIntersecting: item.isIntersecting,
                  intersectionRatio: item.isIntersecting ? 0.5 : 0,
                  boundingClientRect: item.target.getBoundingClientRect(),
                  intersectionRect: item.target.getBoundingClientRect(),
                  rootBounds: null,
                  time: Date.now(),
                }) as IntersectionObserverEntry
            ),
            this
          )
        },
      }
      ioInstances.push(this.instance)
    }

    observe(element: Element) {
      this.instance.elements.add(element)
    }
    unobserve(element: Element) {
      this.instance.elements.delete(element)
    }
    disconnect() {
      this.instance.elements.clear()
    }
    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
  }
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
}

function setRectTop(element: Element, top: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: top,
    top,
    left: 0,
    right: 600,
    bottom: top + 300,
    width: 600,
    height: 300,
    toJSON: () => ({}),
  } as DOMRect)
}

function setScrollY(y: number) {
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    writable: true,
    value: y,
  })
}

beforeEach(() => {
  installMockIO()
  setScrollY(0)
  window.localStorage.clear()
  window.history.replaceState(
    null,
    '',
    '/projects/prj_1/docs/projects-api/issues'
  )
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(0)
    return 1
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('pickActiveSection (spec §5.1)', () => {
  it('returns null for an empty list', () => {
    expect(pickActiveSection([], 0)).toBeNull()
    expect(pickActiveSection([], 500)).toBeNull()
  })

  it('selects the first section at the top of the page (scrollY < 24)', () => {
    const entries = [
      { id: 'intro', top: 10, intersecting: false },
      { id: 'auth', top: 40, intersecting: true },
      { id: 'errors', top: 80, intersecting: true },
    ]
    expect(pickActiveSection(entries, 0)).toBe('intro')
    expect(pickActiveSection(entries, SCROLL_SPY_TOP_OF_PAGE - 1)).toBe('intro')
    // At exactly 24 px, intersection wins.
    expect(pickActiveSection(entries, SCROLL_SPY_TOP_OF_PAGE)).toBe('auth')
  })

  it('picks the topmost intersecting element by getBoundingClientRect().top', () => {
    const entries = [
      { id: 'intro', top: -300, intersecting: false },
      { id: 'auth', top: 180, intersecting: true },
      { id: 'errors', top: 60, intersecting: true },
      { id: 'pagination', top: 420, intersecting: false },
    ]
    expect(pickActiveSection(entries, 400)).toBe('errors')
  })

  it('prefers intersecting child sections over their enclosing parent section', () => {
    const entries = [
      { id: 'page:issues', top: -120, intersecting: true, parentId: null },
      {
        id: 'issues-create',
        top: 40,
        intersecting: true,
        parentId: 'page:issues',
      },
      { id: 'page:goals', top: 320, intersecting: true, parentId: null },
    ]
    expect(pickActiveSection(entries, 300)).toBe('issues-create')
  })

  it('picks the intersecting child over an enclosing parent even when the parent top is higher in the viewport', () => {
    const entries = [
      { id: 'parent', top: 20, intersecting: true, parentId: null },
      { id: 'child', top: 60, intersecting: true, parentId: 'parent' },
    ]
    expect(pickActiveSection(entries, 200)).toBe('child')
  })

  it('falls back to the last section whose top <= 96 px when nothing intersects', () => {
    const entries = [
      { id: 'intro', top: -400, intersecting: false },
      { id: 'auth', top: -20, intersecting: false },
      { id: 'errors', top: SCROLL_SPY_FALLBACK_TOP, intersecting: false },
      {
        id: 'pagination',
        top: SCROLL_SPY_FALLBACK_TOP + 1,
        intersecting: false,
      },
    ]
    expect(pickActiveSection(entries, 600)).toBe('errors')
  })

  it('falls back to the first section when nothing intersects and every top > 96 px', () => {
    const entries = [
      { id: 'intro', top: 140, intersecting: false },
      { id: 'auth', top: 400, intersecting: false },
    ]
    expect(pickActiveSection(entries, 100)).toBe('intro')
  })

  it('checks the 700 ms click lock boundary', () => {
    const start = 10_000
    const until = start + SCROLL_SPY_CLICK_LOCK_MS
    expect(SCROLL_SPY_CLICK_LOCK_MS).toBe(700)
    expect(isSpyLocked(until, start)).toBe(true)
    expect(isSpyLocked(until, until - 1)).toBe(true)
    expect(isSpyLocked(until, until)).toBe(false)
    expect(isSpyLocked(until, until + 50)).toBe(false)
  })
})

describe('scroll-spy observer, TOC and 700 ms click lock', () => {
  it('configures IntersectionObserver with spec §5.1 rootMargin and threshold and highlights DocsToc', () => {
    const entries = [
      { id: 'overview', title: 'Overview' },
      { id: 'parameters', title: 'Parameters' },
      { id: 'returns', title: 'Returns' },
    ]
    render(
      <DocsScrollProvider initialActiveId="overview">
        <DocsTocNav entries={entries} />
        <DocsScrollSection id="overview" title="Overview" depth={2}>
          <h2>Overview</h2>
        </DocsScrollSection>
        <DocsScrollSection id="parameters" title="Parameters" depth={2}>
          <h2>Parameters</h2>
        </DocsScrollSection>
        <DocsScrollSection id="returns" title="Returns" depth={2}>
          <h2>Returns</h2>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    expect(ioInstances).toHaveLength(1)
    expect(ioInstances[0]!.options).toEqual({
      rootMargin: SCROLL_SPY_ROOT_MARGIN,
      threshold: SCROLL_SPY_THRESHOLD,
    })

    const overviewEl = document.getElementById('overview')!
    const paramsEl = document.getElementById('parameters')!
    const returnsEl = document.getElementById('returns')!
    setRectTop(overviewEl, -200)
    setRectTop(paramsEl, 40)
    setRectTop(returnsEl, 240)
    setScrollY(300)

    act(() => {
      ioInstances[0]!.trigger([
        { target: overviewEl, isIntersecting: false },
        { target: paramsEl, isIntersecting: true },
        { target: returnsEl, isIntersecting: true },
      ])
    })

    const toc = screen.getByRole('navigation', { name: 'On this page' })
    expect(
      within(toc).getByRole('link', { name: 'Parameters' })
    ).toHaveAttribute('aria-current', 'location')
    expect(
      within(toc).getByRole('link', { name: 'Overview' })
    ).not.toHaveAttribute('aria-current')
  })

  it('marks the first TOC item aria-current="location" during server render without JS', () => {
    const html = renderToString(
      <DocsScrollProvider initialActiveId="overview">
        <DocsTocNav
          entries={[
            { id: 'overview', title: 'Overview' },
            { id: 'returns', title: 'Returns' },
          ]}
        />
      </DocsScrollProvider>
    )
    expect(html).toContain('href="#overview"')
    expect(html).toContain('aria-current="location"')
  })

  it('holds the clicked TOC item for 700 ms and respects prefers-reduced-motion', () => {
    vi.useFakeTimers()
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    const matchMedia = vi.fn().mockReturnValue({ matches: true })
    vi.stubGlobal('matchMedia', matchMedia)
    expect(docsScrollBehavior()).toBe('auto')
    matchMedia.mockReturnValue({ matches: false })
    expect(docsScrollBehavior()).toBe('smooth')

    render(
      <DocsScrollProvider initialActiveId="overview">
        <DocsTocNav
          entries={[
            { id: 'overview', title: 'Overview' },
            { id: 'parameters', title: 'Parameters' },
            { id: 'returns', title: 'Returns' },
          ]}
        />
        <DocsScrollSection id="overview" title="Overview" depth={2}>
          <h2>Overview</h2>
        </DocsScrollSection>
        <DocsScrollSection id="parameters" title="Parameters" depth={2}>
          <h2>Parameters</h2>
        </DocsScrollSection>
        <DocsScrollSection id="returns" title="Returns" depth={2}>
          <h2>Returns</h2>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    const overviewEl = document.getElementById('overview')!
    const paramsEl = document.getElementById('parameters')!
    const returnsEl = document.getElementById('returns')!
    setRectTop(overviewEl, -300)
    setRectTop(paramsEl, 30)
    setRectTop(returnsEl, 400)

    const toc = screen.getByRole('navigation', { name: 'On this page' })
    fireEvent.click(within(toc).getByRole('link', { name: 'Returns' }))
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    })
    expect(within(toc).getByRole('link', { name: 'Returns' })).toHaveAttribute(
      'aria-current',
      'location'
    )

    // Mid-scroll IO events during the 700 ms click lock are ignored.
    setScrollY(500)
    act(() => {
      vi.advanceTimersByTime(400)
      ioInstances[0]!.trigger([{ target: paramsEl, isIntersecting: true }])
    })
    expect(within(toc).getByRole('link', { name: 'Returns' })).toHaveAttribute(
      'aria-current',
      'location'
    )

    // After 700 ms lock expires, scroll-spy resumes.
    act(() => {
      vi.advanceTimersByTime(350)
    })
    expect(
      within(toc).getByRole('link', { name: 'Parameters' })
    ).toHaveAttribute('aria-current', 'location')
  })
})

describe('continuous mode URL, menu and history rules (spec §5.4)', () => {
  it('replaces URL on passive scroll preserving query params and never spams history', () => {
    window.history.replaceState(
      null,
      '',
      '/projects/prj_1/docs/projects-api/issues?lang=TypeScript'
    )
    const replaceSpy = vi.spyOn(window.history, 'replaceState')
    const pushSpy = vi.spyOn(window.history, 'pushState')
    const base = '/projects/prj_1/docs'
    const menuScrollSpy = vi.fn()
    Element.prototype.scrollIntoView = menuScrollSpy
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
      {},
    ] as unknown as DOMRectList)

    render(
      <DocsScrollProvider continuous initialActiveId="page:projects-api/issues">
        <DocsSetMenuNav
          menu={menuFixture()}
          base={base}
          activePageId="pg_issues"
        />
        <DocsScrollSection
          id="page:projects-api/issues"
          sectionKey="projects-api/issues"
          title="The Issue object"
          depth={1}
          canonicalHref={`${base}/projects-api/issues`}
        >
          <h1>The Issue object</h1>
        </DocsScrollSection>
        <DocsScrollSection
          id="page:projects-api/goals"
          sectionKey="projects-api/goals"
          title="The Goal object"
          depth={1}
          canonicalHref={`${base}/projects-api/goals`}
        >
          <h2>The Goal object</h2>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    replaceSpy.mockClear()
    pushSpy.mockClear()

    const issuesEl = document.getElementById('page:projects-api/issues')!
    const goalsEl = document.getElementById('page:projects-api/goals')!
    setRectTop(issuesEl, -400)
    setRectTop(goalsEl, 40)
    setScrollY(500)

    act(() => {
      ioInstances[0]!.trigger([
        { target: issuesEl, isIntersecting: false },
        { target: goalsEl, isIntersecting: true },
      ])
    })

    expect(pushSpy).not.toHaveBeenCalled()
    expect(replaceSpy).toHaveBeenCalledTimes(1)
    expect(replaceSpy).toHaveBeenCalledWith(
      null,
      '',
      '/projects/prj_1/docs/projects-api/goals?lang=TypeScript'
    )
    expect(
      screen.getByRole('link', { name: 'The Goal object' })
    ).toHaveAttribute('aria-current', 'page')

    // Calling replaceDocsUrl with the same href is a no-op.
    expect(
      replaceDocsUrl('/projects/prj_1/docs/projects-api/goals?lang=TypeScript')
    ).toBe(false)
    expect(replaceSpy).toHaveBeenCalledTimes(1)
    expect(
      continuousSectionHref('/docs/api/customers#create', '?lang=curl')
    ).toBe('/docs/api/customers?lang=curl#create')
  })

  it('pushes history and smooth-scrolls for in-window menu clicks, but lets out-of-window links navigate', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const pushSpy = vi.spyOn(window.history, 'pushState')
    const base = '/projects/prj_1/docs'
    const menu = menuFixture()

    // Only `issues` is in DOM; `goals` is outside the DOM window.
    render(
      <DocsScrollProvider continuous initialActiveId="page:projects-api/issues">
        <DocsSetMenuNav menu={menu} base={base} activePageId="pg_issues" />
        <DocsScrollSection
          id="page:projects-api/issues"
          sectionKey="projects-api/issues"
          title="The Issue object"
          depth={1}
          canonicalHref={`${base}/projects-api/issues`}
        >
          <DocsScrollSection
            id="issues-create"
            title="Create an Issue"
            depth={3}
            canonicalHref={`${base}/projects-api/issues#issues-create`}
          >
            <h3>Create an Issue</h3>
          </DocsScrollSection>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    // Clicking an item inside the DOM window prevents navigation and calls pushState.
    const createLink = screen.getByRole('link', { name: 'Create an Issue' })
    const inWindowClick = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
    })
    act(() => {
      createLink.dispatchEvent(inWindowClick)
    })
    expect(inWindowClick.defaultPrevented).toBe(true)
    expect(pushSpy).toHaveBeenCalledWith(
      null,
      '',
      `${base}/projects-api/issues#issues-create`
    )
    expect(scrollIntoView).toHaveBeenCalled()

    // Clicking an item outside the DOM window does NOT prevent default navigation.
    pushSpy.mockClear()
    const goalLink = screen.getByRole('link', { name: 'The Goal object' })
    const outOfWindowClick = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
    })
    act(() => {
      goalLink.dispatchEvent(outOfWindowClick)
    })
    expect(outOfWindowClick.defaultPrevented).toBe(false)
    expect(pushSpy).not.toHaveBeenCalled()
  })

  it('resolves a prefixed block anchor on a non-primary continuous page in jumpTo', () => {
    const base = '/projects/prj_1/docs'
    const scrolled: Element[] = []
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this)
    }

    function JumpTrigger() {
      const { jumpTo } = useDocsScroll()
      return (
        <button
          type="button"
          onClick={() =>
            jumpTo({ href: `${base}/projects-api/goals#parameters` }, 'push')
          }
        >
          Jump to Goals parameters
        </button>
      )
    }

    render(
      <DocsScrollProvider continuous initialActiveId="page:projects-api/issues">
        <JumpTrigger />
        <DocsScrollSection
          id="page:projects-api/issues"
          sectionKey="projects-api/issues"
          title="The Issue object"
          depth={1}
          canonicalHref={`${base}/projects-api/issues`}
        >
          <section id="parameters">
            <h2>Issue parameters</h2>
          </section>
        </DocsScrollSection>
        <DocsScrollSection
          id="page:projects-api/goals"
          sectionKey="projects-api/goals"
          title="The Goal object"
          depth={1}
          canonicalHref={`${base}/projects-api/goals`}
        >
          <section id="projects-api-goals--parameters">
            <h2>Goal parameters</h2>
          </section>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Jump to Goals parameters' })
    )

    expect(scrolled).toHaveLength(1)
    expect(scrolled[0]).toBe(
      document.getElementById('projects-api-goals--parameters')
    )
  })
})

describe('deep-link landing (spec §5.1, §5.2, §5.4)', () => {
  it('lands on the hashed operation section, preserves #hash on mount, and switches the code panel', () => {
    const base = '/projects/prj_1/docs'
    window.history.replaceState(
      null,
      '',
      `${base}/projects-api/issues#issues-create`
    )
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const replaceSpy = vi.spyOn(window.history, 'replaceState')

    const issueExamples = [
      {
        language: 'curl',
        title: 'List issues',
        code: 'curl -X GET /v1/issues',
        method: 'GET',
        path: '/v1/issues',
      },
    ]
    const createExamples = [
      {
        language: 'curl',
        title: 'Create issue',
        code: 'curl -X POST /v1/issues',
        method: 'POST',
        path: '/v1/issues',
      },
    ]

    render(
      <DocsScrollProvider continuous initialActiveId="page:projects-api/issues">
        <DocsShell
          reference
          nav={
            <DocsSetMenuNav
              menu={menuFixture()}
              base={base}
              activePageId="pg_issues"
            />
          }
          aside={<DocsFollowingCodePanel fallback={issueExamples} />}
        >
          <DocsScrollSection
            id="page:projects-api/issues"
            sectionKey="projects-api/issues"
            title="The Issue object"
            depth={1}
            canonicalHref={`${base}/projects-api/issues`}
            examples={issueExamples}
          >
            <DocsScrollSection
              id="issues-create"
              title="Create an Issue"
              depth={3}
              canonicalHref={`${base}/projects-api/issues#issues-create`}
              examples={createExamples}
            >
              <h3>Create an Issue</h3>
            </DocsScrollSection>
          </DocsScrollSection>
        </DocsShell>
      </DocsScrollProvider>
    )

    expect(window.location.hash).toBe('#issues-create')
    expect(replaceSpy).not.toHaveBeenCalled()
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    const desktopRight = document.querySelector<HTMLElement>(
      '.xl\\:block[data-column="right"]'
    )!
    expect(desktopRight).toHaveTextContent('curl -X POST /v1/issues')
    const menus = screen.getAllByRole('navigation', {
      name: 'API reference pages',
    })
    for (const menu of menus)
      expect(
        within(menu).getByRole('link', { name: 'Create an Issue' })
      ).toHaveAttribute('aria-current', 'page')
  })

  it('preserves a block #hash on the target page until scrolling to another section', () => {
    const base = '/projects/prj_1/docs'
    window.history.replaceState(
      null,
      '',
      `${base}/projects-api/issues#parameters`
    )
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    render(
      <DocsScrollProvider continuous initialActiveId="page:projects-api/issues">
        <DocsScrollSection
          id="page:projects-api/issues"
          sectionKey="projects-api/issues"
          title="The Issue object"
          depth={1}
          canonicalHref={`${base}/projects-api/issues`}
        >
          <section id="parameters">
            <h2>Parameters</h2>
          </section>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    expect(window.location.hash).toBe('#parameters')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  })
})

describe('code panel switching & unified DocsReference right column (spec §5.3)', () => {
  it('switches code examples across sections, preserves language tab + ?lang=, and clears on empty examples', () => {
    const createExamples = [
      {
        language: 'curl',
        title: 'Create customer',
        code: 'curl -X POST /v1/customers',
        method: 'POST',
        path: '/v1/customers',
      },
      {
        language: 'TypeScript',
        title: 'Create customer',
        code: 'await client.customers.create({ email })',
        method: 'POST',
        path: '/v1/customers',
      },
    ]
    const retrieveExamples = [
      {
        language: 'curl',
        title: 'Retrieve customer',
        code: 'curl -X GET /v1/customers/{id}',
        method: 'GET',
        path: '/v1/customers/{id}',
      },
      {
        language: 'TypeScript',
        title: 'Retrieve customer',
        code: 'await client.customers.retrieve(id)',
        method: 'GET',
        path: '/v1/customers/{id}',
      },
    ]

    render(
      <DocsScrollProvider continuous initialActiveId="create">
        <DocsFollowingCodePanel fallback={createExamples} />
        <DocsScrollSection
          id="create"
          title="Create a customer"
          depth={1}
          canonicalHref="/projects/prj_1/docs/api/customers/create"
          examples={createExamples}
        >
          <h2>Create a customer</h2>
        </DocsScrollSection>
        <DocsScrollSection
          id="retrieve"
          title="Retrieve a customer"
          depth={1}
          canonicalHref="/projects/prj_1/docs/api/customers/retrieve"
          examples={retrieveExamples}
        >
          <h2>Retrieve a customer</h2>
        </DocsScrollSection>
        <DocsScrollSection
          id="concept"
          title="How billing works"
          depth={1}
          canonicalHref="/projects/prj_1/docs/api/concepts"
          examples={[]}
        >
          <h2>How billing works</h2>
        </DocsScrollSection>
      </DocsScrollProvider>
    )

    // Choose TypeScript tab -> stored in localStorage and ?lang= via replaceState.
    const pushSpy = vi.spyOn(window.history, 'pushState')
    fireEvent.click(screen.getByRole('tab', { name: 'TypeScript' }))
    expect(window.localStorage.getItem(DOCS_CODE_LANGUAGE_STORAGE_KEY)).toBe(
      'TypeScript'
    )
    expect(new URLSearchParams(window.location.search).get('lang')).toBe(
      'TypeScript'
    )
    expect(pushSpy).not.toHaveBeenCalled()
    expect(
      screen.getByText('await client.customers.create({ email })')
    ).toBeInTheDocument()

    // Scroll to Retrieve -> swaps code panel and preserves TypeScript tab.
    const createEl = document.getElementById('create')!
    const retrieveEl = document.getElementById('retrieve')!
    const conceptEl = document.getElementById('concept')!
    setRectTop(createEl, -400)
    setRectTop(retrieveEl, 40)
    setRectTop(conceptEl, 500)
    setScrollY(500)
    act(() => {
      ioInstances[0]!.trigger([
        { target: createEl, isIntersecting: false },
        { target: retrieveEl, isIntersecting: true },
      ])
    })
    expect(screen.getByRole('tab', { name: 'TypeScript' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(
      screen.getByText('await client.customers.retrieve(id)')
    ).toBeInTheDocument()

    // Scroll to conceptual section with examples: [] -> clears previous snippet.
    setRectTop(retrieveEl, -400)
    setRectTop(conceptEl, 40)
    setScrollY(1000)
    act(() => {
      ioInstances[0]!.trigger([
        { target: retrieveEl, isIntersecting: false },
        { target: conceptEl, isIntersecting: true },
      ])
    })
    expect(screen.queryByText('await client.customers.retrieve(id)')).toBeNull()
    expect(
      screen.getByText('No code example for this section.')
    ).toBeInTheDocument()
  })

  it('unifies OpenAPI and MCP references under DocsShell without duplicate desktop code columns', () => {
    const openapi: NonNullable<DocsSection['generated']> = {
      rendererKey: 'openapi',
      generatorVersion: '1',
      verifiedSha: 'sha',
      snapshot: {
        title: 'Projects API',
        document: { servers: [{ url: 'https://api.example.com' }] },
        operations: [
          {
            operationId: 'issues-list',
            method: 'get',
            path: '/v1/issues',
            summary: 'List issues',
          },
          {
            operationId: 'issues-create',
            method: 'post',
            path: '/v1/issues',
            summary: 'Create an issue',
          },
        ],
      },
    }

    const { container } = render(
      <DocsScrollProvider continuous initialActiveId="issues-list">
        <DocsShell
          reference
          nav={<nav />}
          aside={<DocsFollowingCodePanel fallback={[]} />}
        >
          <DocsReference
            generated={openapi}
            pageHref="/projects/prj_1/docs/projects-api/issues"
          />
        </DocsShell>
      </DocsScrollProvider>
    )

    // No duplicate inner desktop 2-col grid in DocsReference.
    const listSection = document.getElementById('issues-list')!
    expect(listSection.className).not.toContain('xl:grid-cols-')
    expect(
      listSection.querySelector('[data-column="right"]')!.className
    ).toContain('xl:hidden')

    // Single shell-owned sticky right pane tracks active OpenAPI operation.
    const desktopRight = container.querySelector<HTMLElement>(
      '.xl\\:block[data-column="right"]'
    )!
    expect(desktopRight).toHaveTextContent(
      'curl -X GET "https://api.example.com/v1/issues"'
    )

    const createSection = document.getElementById('issues-create')!
    setRectTop(listSection, -300)
    setRectTop(createSection, 30)
    setScrollY(400)
    act(() => {
      ioInstances[0]!.trigger([
        { target: listSection, isIntersecting: false },
        { target: createSection, isIntersecting: true },
      ])
    })

    expect(desktopRight).toHaveTextContent(
      'curl -X POST "https://api.example.com/v1/issues"'
    )
  })

  it('registers MCP tool examples into DocsScrollContext and hides inline panel at xl', () => {
    const mcp: NonNullable<DocsSection['generated']> = {
      rendererKey: 'mcp-tool-registry',
      generatorVersion: '1',
      verifiedSha: 'sha',
      snapshot: {
        tools: [
          {
            name: 'issues_list',
            description: 'List issues.',
            inputSchema: {
              type: 'object',
              properties: { limit: { type: 'integer', example: 20 } },
            },
          },
          {
            name: 'issues_create',
            description: 'Create an issue.',
            inputSchema: {
              type: 'object',
              properties: { title: { type: 'string', example: 'Ship reader' } },
            },
            outputSchema: {
              type: 'object',
              properties: { id: { type: 'string', example: 'iss_1' } },
            },
          },
        ],
      },
    }

    const { container } = render(
      <DocsScrollProvider continuous initialActiveId="issues_list">
        <DocsShell
          reference
          nav={<nav />}
          aside={<DocsFollowingCodePanel fallback={[]} />}
        >
          <DocsReference
            generated={mcp}
            pageHref="/projects/prj_1/docs/mcp/tools"
          />
        </DocsShell>
      </DocsScrollProvider>
    )

    const listTool = document.getElementById('issues_list')!
    const createTool = document.getElementById('issues_create')!
    expect(listTool.className).not.toContain('xl:grid-cols-')
    expect(
      listTool.querySelector('[data-column="right"]')!.className
    ).toContain('xl:hidden')

    const desktopRight = container.querySelector<HTMLElement>(
      '.xl\\:block[data-column="right"]'
    )!
    expect(desktopRight).toHaveTextContent('"limit": 20')

    setRectTop(listTool, -300)
    setRectTop(createTool, 30)
    setScrollY(400)
    act(() => {
      ioInstances[0]!.trigger([
        { target: listTool, isIntersecting: false },
        { target: createTool, isIntersecting: true },
      ])
    })

    expect(desktopRight).toHaveTextContent('"title": "Ship reader"')
    expect(desktopRight).toHaveTextContent('"id": "iss_1"')
  })

  it('panelExamplesFor walks up from headings without examples to enclosing section, but stops on explicit []', () => {
    const fallback = [{ language: 'curl', title: 'Page', code: 'curl /page' }]
    const op = [{ language: 'curl', title: 'Op', code: 'curl /op' }]
    const sections = [
      { id: 'op-1', title: 'Op 1', depth: 1, examples: op },
      { id: 'op-1-params', title: 'Parameters', depth: 2 },
      { id: 'overview', title: 'Overview', depth: 1, examples: [] },
    ]
    expect(panelExamplesFor(sections, 'op-1-params', fallback)).toEqual({
      sourceId: 'op-1',
      examples: op,
    })
    expect(panelExamplesFor(sections, 'overview', fallback)).toEqual({
      sourceId: 'overview',
      examples: [],
    })
    expect(panelExamplesFor([], null, fallback)).toEqual({
      sourceId: null,
      examples: fallback,
    })
  })

  it('panelExamplesFor does not leak a previous operation examples into a later sibling-depth extras section', () => {
    const fallback = [{ language: 'curl', title: 'Page', code: 'curl /page' }]
    const op = [{ language: 'curl', title: 'Op', code: 'curl /op' }]
    const sections = [
      { id: 'block', title: 'Block', depth: 2 },
      { id: 'op', title: 'Operation', depth: 3, examples: op },
      { id: 'extras', title: 'Extras', depth: 2 },
    ]
    expect(panelExamplesFor(sections, 'extras', fallback)).toEqual({
      sourceId: null,
      examples: fallback,
    })
  })

  it('DocsPageActions clears its reset timer on unmount', async () => {
    vi.useFakeTimers()
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const { unmount } = render(
      <DocsPageActions
        markdown="# Hello"
        markdownHref="/api/projects/prj_1/docs/markdown/hello"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Copy as Markdown' }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    unmount()
    expect(clearSpy).toHaveBeenCalled()
  })

  it('DocsCodePanel honors ?lang= from URL over localStorage on mount', () => {
    window.localStorage.setItem(DOCS_CODE_LANGUAGE_STORAGE_KEY, 'curl')
    window.history.replaceState(null, '', '/docs/api?lang=TypeScript')
    render(
      <DocsCodePanel
        examples={[
          { language: 'curl', title: 'cURL', code: 'curl /v1/x' },
          { language: 'TypeScript', title: 'SDK', code: 'await x()' },
        ]}
      />
    )
    expect(screen.getByRole('tab', { name: 'TypeScript' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.getByText('await x()')).toBeInTheDocument()
  })
})
