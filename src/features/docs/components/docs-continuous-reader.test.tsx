/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { menuFixture } from '../docs-catalog-fixtures.js'
import {
  CONTINUOUS_KEEP_RADIUS,
  CONTINUOUS_SENTINEL_ROOT_MARGIN,
  CONTINUOUS_VIRTUALIZE_THRESHOLD,
  buildContinuousManifest,
  continuousPageSectionId,
  initialContinuousWindow,
  nextContinuousBatch,
  shouldCollapseSection,
} from '../docs-continuous.js'
import * as docsPageView from '../docs-page-view.js'
import { DocsContinuousReader } from './docs-continuous-reader.js'
import { DocsOperationStream } from './docs-operation-stream.js'
import { DocsReference } from './docs-reference.js'
import {
  DocsScrollProvider,
  SCROLL_SPY_ROOT_MARGIN,
  useDocsScroll,
  type DocsScrollSectionMeta,
} from './docs-scroll-context.js'

vi.mock('./docs-page-actions.js', () => ({ DocsPageActions: () => null }))

type MockIOInstance = {
  callback: IntersectionObserverCallback
  options: IntersectionObserverInit | undefined
  elements: Set<Element>
  trigger: (element: Element, isIntersecting: boolean) => void
  triggerMany: (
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
      this.thresholds = []
      this.instance = {
        callback,
        options,
        elements: new Set(),
        trigger: (target, isIntersecting) => {
          callback(
            [
              {
                target,
                isIntersecting,
                intersectionRatio: isIntersecting ? 1 : 0,
                boundingClientRect: target.getBoundingClientRect(),
                intersectionRect: target.getBoundingClientRect(),
                rootBounds: null,
                time: Date.now(),
              } as IntersectionObserverEntry,
            ],
            this
          )
        },
        triggerMany: (items) => {
          callback(
            items.map(
              (item) =>
                ({
                  target: item.target,
                  isIntersecting: item.isIntersecting,
                  intersectionRatio: item.isIntersecting ? 1 : 0,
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

function makeDetail(index: number): DocsPageDetail {
  const key = `api/op-${index}`
  return {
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
      id: `pg_${index}`,
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key,
      title: `Operation ${index}`,
      summary: `Summary for operation ${index}.`,
      entityId: null,
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: index,
      publishedRevisionId: 'rev_1',
      structureVersion: 1,
      createdAt: 1,
      updatedAt: 1_700_000_000,
    },
    sections: [
      {
        object: 'projects.docs-section',
        id: `sec_${index}`,
        tenantId: 'ten_1',
        projectId: 'prj_1',
        pageId: `pg_${index}`,
        key: 'details',
        title: 'Details',
        order: 0,
        owner: 'authored',
        bodyMarkdown: `Body for operation ${index}.`,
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
}

function makeManifest(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    pageId: `pg_${index}`,
    pageKey: `api/op-${index}`,
    canonicalPath: `/projects/prj_1/docs/api/op-${index}`,
    label: `Operation ${index}`,
  }))
}

beforeEach(() => {
  installMockIO()
  window.history.replaceState(null, '', '/projects/prj_1/docs/api/op-0')
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(0)
    return 1
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('continuous reference helpers (spec §5.2)', () => {
  it('deduplicates anchored menu entries into one flat page manifest', () => {
    const manifest = buildContinuousManifest(
      menuFixture(),
      '/projects/prj_1/docs'
    )
    expect(manifest).toEqual([
      {
        pageId: 'pg_issues',
        pageKey: 'projects-api/issues',
        canonicalPath: '/projects/prj_1/docs/projects-api/issues',
        label: 'The Issue object',
      },
      {
        pageId: 'pg_goals',
        pageKey: 'projects-api/goals',
        canonicalPath: '/projects/prj_1/docs/projects-api/goals',
        label: 'The Goal object',
      },
    ])
  })

  it('builds a 3-section SSR window [target, next_1, next_2] and incremental batches', () => {
    const manifest = makeManifest(6)
    const win = initialContinuousWindow(manifest, { pageKey: 'api/op-2' })
    expect(win.targetIndex).toBe(2)
    expect(win.endIndex).toBe(5)
    expect(win.windowItems.map((item) => item.pageKey)).toEqual([
      'api/op-2',
      'api/op-3',
      'api/op-4',
    ])

    expect(nextContinuousBatch(manifest, 2, 5, 'after', 2)).toEqual({
      keys: ['api/op-5'],
      nextStartIndex: 2,
      nextEndIndex: 6,
    })
    expect(nextContinuousBatch(manifest, 2, 5, 'before', 2)).toEqual({
      keys: ['api/op-0', 'api/op-1'],
      nextStartIndex: 0,
      nextEndIndex: 5,
    })
  })

  it('keeps all sections up to 40 and collapses >20 items away above 40', () => {
    expect(shouldCollapseSection(CONTINUOUS_VIRTUALIZE_THRESHOLD, 0, 39)).toBe(
      false
    )
    expect(
      shouldCollapseSection(
        CONTINUOUS_VIRTUALIZE_THRESHOLD + 1,
        0,
        CONTINUOUS_KEEP_RADIUS
      )
    ).toBe(false)
    expect(
      shouldCollapseSection(
        CONTINUOUS_VIRTUALIZE_THRESHOLD + 1,
        0,
        CONTINUOUS_KEEP_RADIUS + 1
      )
    ).toBe(true)
  })
})

describe('DocsContinuousReader', () => {
  it('renders [target, next_1, next_2] with single h1, data-section-key and bottom incremental fetch', async () => {
    const manifest = makeManifest(5)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          items: [
            { pageKey: 'api/op-3', detail: makeDetail(3) },
            { pageKey: 'api/op-4', detail: makeDetail(4) },
          ],
        },
        error: null,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container } = render(
      <DocsScrollProvider
        continuous
        initialActiveId={continuousPageSectionId('api/op-0')}
      >
        <DocsContinuousReader
          projectId="prj_1"
          base="/projects/prj_1/docs"
          manifest={manifest}
          initialPages={[makeDetail(0), makeDetail(1), makeDetail(2)]}
          initialStartIndex={0}
          initialEndIndex={3}
          targetKey="api/op-0"
        />
      </DocsScrollProvider>
    )

    expect(
      container.querySelector('[data-type="multi-page-reference"]')
    ).toBeInTheDocument()
    expect(
      [...container.querySelectorAll('[data-section-key]')].map((el) =>
        el.getAttribute('data-section-key')
      )
    ).toEqual(['api/op-0', 'api/op-1', 'api/op-2'])
    // Only the target page has h1; adjacent pages use h2.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Operation 0' })
    ).toBeInTheDocument()
    expect(document.getElementById('details')).toBeInTheDocument()
    expect(document.getElementById('api-op-1--details')).toBeInTheDocument()

    // Trigger bottom sentinel observer (rootMargin: 600px 0px).
    const bottomSentinel = container.querySelector(
      '[data-continuous-sentinel="bottom"]'
    )!
    const bottomObserver = ioInstances.find((io) =>
      io.elements.has(bottomSentinel)
    )!
    expect(bottomObserver.options?.rootMargin).toBe(
      CONTINUOUS_SENTINEL_ROOT_MARGIN
    )

    act(() => {
      bottomObserver.trigger(bottomSentinel, true)
    })

    await waitFor(() => {
      expect(screen.getByText('Body for operation 3.')).toBeInTheDocument()
      expect(screen.getByText('Body for operation 4.')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projects/prj_1/docs/fragment?keys=api%2Fop-3%2Capi%2Fop-4',
      expect.objectContaining({ headers: { accept: 'application/json' } })
    )
    expect(
      container.querySelector('[data-continuous-sentinel="bottom"]')
    ).toBeNull()
  })

  it('prepends previous sections on top sentinel and preserves scroll position via scrollHeight delta', async () => {
    const manifest = makeManifest(5)
    window.history.replaceState(null, '', '/projects/prj_1/docs/api/op-2')
    const scrollBySpy = vi.fn()
    vi.stubGlobal('scrollBy', scrollBySpy)

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          items: [
            { pageKey: 'api/op-0', detail: makeDetail(0) },
            { pageKey: 'api/op-1', detail: makeDetail(1) },
          ],
        },
        error: null,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container } = render(
      <DocsScrollProvider
        continuous
        initialActiveId={continuousPageSectionId('api/op-2')}
      >
        <DocsContinuousReader
          projectId="prj_1"
          base="/projects/prj_1/docs"
          manifest={manifest}
          initialPages={[makeDetail(2), makeDetail(3), makeDetail(4)]}
          initialStartIndex={2}
          initialEndIndex={5}
          targetKey="api/op-2"
        />
      </DocsScrollProvider>
    )

    const wrapper = container.querySelector<HTMLElement>(
      '[data-type="multi-page-reference"]'
    )!
    // Each rendered section contributes 375 px -> prepending 2 sections adds 750 px.
    Object.defineProperty(wrapper, 'scrollHeight', {
      configurable: true,
      get: () => wrapper.querySelectorAll('[data-section-key]').length * 375,
    })

    const topSentinel = container.querySelector(
      '[data-continuous-sentinel="top"]'
    )!
    const topObserver = ioInstances.find((io) => io.elements.has(topSentinel))!

    act(() => {
      topObserver.trigger(topSentinel, true)
    })

    await waitFor(() => {
      expect(screen.getByText('Body for operation 0.')).toBeInTheDocument()
      expect(screen.getByText('Body for operation 1.')).toBeInTheDocument()
    })

    expect(
      [...container.querySelectorAll('[data-section-key]')].map((el) =>
        el.getAttribute('data-section-key')
      )
    ).toEqual(['api/op-0', 'api/op-1', 'api/op-2', 'api/op-3', 'api/op-4'])
    // Explicit scrollHeight delta fallback shifted scroll by +750 px.
    expect(scrollBySpy).toHaveBeenCalledWith(0, 750)
  })

  it('collapses off-screen sections >20 items away when >40 sections are loaded', () => {
    const manifest = makeManifest(45)
    const initialPages = Array.from({ length: 45 }, (_, index) =>
      makeDetail(index)
    )

    const { container } = render(
      <DocsScrollProvider
        continuous
        initialActiveId={continuousPageSectionId('api/op-0')}
      >
        <DocsContinuousReader
          projectId="prj_1"
          base="/projects/prj_1/docs"
          manifest={manifest}
          initialPages={initialPages}
          initialStartIndex={0}
          initialEndIndex={45}
          targetKey="api/op-0"
        />
      </DocsScrollProvider>
    )

    // Index 0..20 stay mounted; index 21..44 collapse to fixed-height placeholders.
    expect(screen.getByText('Body for operation 0.')).toBeInTheDocument()
    expect(screen.getByText('Body for operation 20.')).toBeInTheDocument()
    expect(screen.queryByText('Body for operation 21.')).toBeNull()
    const collapsed = container.querySelector<HTMLElement>(
      '[data-collapsed-section="api/op-21"]'
    )!
    expect(collapsed).toBeInTheDocument()
    expect(collapsed.style.minHeight).toBe('480px')
  })

  it('keeps buildDocsPageView calls bounded when the active section changes across 3 pages', () => {
    const manifest = makeManifest(3)
    const initialPages = [makeDetail(0), makeDetail(1), makeDetail(2)]
    const buildSpy = vi.spyOn(docsPageView, 'buildDocsPageView')

    function ActiveProbe() {
      const { activeId } = useDocsScroll()
      return <output data-testid="active-id">{activeId ?? ''}</output>
    }

    render(
      <DocsScrollProvider
        continuous
        initialActiveId={continuousPageSectionId('api/op-0')}
      >
        <ActiveProbe />
        <DocsContinuousReader
          projectId="prj_1"
          base="/projects/prj_1/docs"
          manifest={manifest}
          initialPages={initialPages}
          initialStartIndex={0}
          initialEndIndex={3}
          targetKey="api/op-0"
        />
      </DocsScrollProvider>
    )

    expect(buildSpy).toHaveBeenCalled()
    buildSpy.mockClear()

    const spyObserver = ioInstances.find(
      (io) => io.options?.rootMargin === SCROLL_SPY_ROOT_MARGIN
    )!
    const op0 = document.getElementById(continuousPageSectionId('api/op-0'))!
    const op1 = document.getElementById(continuousPageSectionId('api/op-1'))!
    const op2 = document.getElementById(continuousPageSectionId('api/op-2'))!

    const setTop = (el: Element, top: number) =>
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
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

    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 500,
    })
    setTop(op0, -400)
    setTop(op1, 40)
    setTop(op2, 500)

    act(() => {
      spyObserver.triggerMany([
        { target: op0, isIntersecting: false },
        { target: op1, isIntersecting: true },
        { target: op2, isIntersecting: false },
      ])
    })

    expect(screen.getByTestId('active-id')).toHaveTextContent(
      continuousPageSectionId('api/op-1')
    )
    expect(window.location.pathname).toBe('/projects/prj_1/docs/api/op-1')

    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 900,
    })
    setTop(op1, -400)
    setTop(op2, 40)

    act(() => {
      spyObserver.triggerMany([
        { target: op1, isIntersecting: false },
        { target: op2, isIntersecting: true },
      ])
    })

    expect(screen.getByTestId('active-id')).toHaveTextContent(
      continuousPageSectionId('api/op-2')
    )
    expect(window.location.pathname).toBe('/projects/prj_1/docs/api/op-2')
    expect(buildSpy).not.toHaveBeenCalled()
  })

  it('registers intro and auth sections on a non-primary OpenAPI page with canonicalHref hashes matching their DOM ids', () => {
    const manifest = makeManifest(2)
    const openApiPage: DocsPageDetail = {
      ...makeDetail(1),
      sections: [
        {
          object: 'projects.docs-section',
          id: 'sec_openapi_1',
          tenantId: 'ten_1',
          projectId: 'prj_1',
          pageId: 'pg_1',
          key: 'reference',
          title: 'Reference',
          order: 0,
          owner: 'generated',
          bodyMarkdown: '',
          generated: {
            rendererKey: 'openapi',
            generatorVersion: '1',
            verifiedSha: 'sha',
            snapshot: {
              title: 'Secondary API',
              document: {
                info: {
                  title: 'Secondary API',
                  description: 'Overview of the secondary API.',
                },
                servers: [{ url: 'https://api.example.com' }],
                components: {
                  securitySchemes: {
                    bearerAuth: { type: 'http', scheme: 'bearer' },
                  },
                },
              },
              operations: [
                {
                  operationId: 'secondary-list',
                  method: 'get',
                  path: '/v1/secondary',
                  summary: 'List secondary items',
                },
              ],
            },
          },
          sourceFingerprint: null,
          verifiedRevision: null,
          verifiedAt: null,
          visibility: 'internal',
          version: 1,
          createdAt: 1,
          updatedAt: 1,
        } as unknown as DocsSection,
      ],
    }

    let registered: readonly DocsScrollSectionMeta[] = []
    function SectionsProbe() {
      registered = useDocsScroll().sections
      return null
    }

    render(
      <DocsScrollProvider
        continuous
        initialActiveId={continuousPageSectionId('api/op-0')}
      >
        <SectionsProbe />
        <DocsContinuousReader
          projectId="prj_1"
          base="/projects/prj_1/docs"
          manifest={manifest}
          initialPages={[makeDetail(0), openApiPage]}
          initialStartIndex={0}
          initialEndIndex={2}
          targetKey="api/op-0"
        />
      </DocsScrollProvider>
    )

    const introSection = document.getElementById('api-op-1--introduction')!
    const authSection = document.getElementById('api-op-1--authentication')!
    expect(introSection).toBeInTheDocument()
    expect(authSection).toBeInTheDocument()

    const introMeta = registered.find((meta) => meta.id === introSection.id)
    const authMeta = registered.find((meta) => meta.id === authSection.id)
    expect(introMeta?.canonicalHref).toBe(
      '/projects/prj_1/docs/api/op-1#api-op-1--introduction'
    )
    expect(authMeta?.canonicalHref).toBe(
      '/projects/prj_1/docs/api/op-1#api-op-1--authentication'
    )
    expect(introSection.id).toBe(
      new URL(introMeta!.canonicalHref!, 'https://docs.test').hash.slice(1)
    )
    expect(authSection.id).toBe(
      new URL(authMeta!.canonicalHref!, 'https://docs.test').hash.slice(1)
    )
  })
})

describe('DocsOperationStream for large generated snapshots (spec §5.2)', () => {
  it('caps initial hydrated operations at 12, streams more on scroll, and reveals deep-linked #anchors', () => {
    const operations = Array.from({ length: 20 }, (_, index) => ({
      operationId: `op-${index}`,
      method: 'get',
      path: `/v1/items/${index}`,
      summary: `Operation ${index}`,
    }))
    const snapshot: NonNullable<DocsSection['generated']> = {
      rendererKey: 'openapi',
      generatorVersion: '1',
      verifiedSha: 'sha',
      snapshot: {
        title: 'Items API',
        operations,
      },
    }

    const { unmount } = render(
      <DocsScrollProvider continuous>
        <DocsReference
          generated={snapshot}
          pageHref="/projects/prj_1/docs/api/items"
        />
      </DocsScrollProvider>
    )

    expect(document.getElementById('op-0')).toBeInTheDocument()
    expect(document.getElementById('op-11')).toBeInTheDocument()
    expect(document.getElementById('op-12')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Show more/ }))
    expect(document.getElementById('op-19')).toBeInTheDocument()
    unmount()

    // Deep-linked #op-17 immediately reveals up to op-17 + adjacent cards.
    window.history.replaceState(
      null,
      '',
      '/projects/prj_1/docs/api/items#op-17'
    )
    render(
      <DocsScrollProvider continuous>
        <DocsOperationStream ids={operations.map((op) => op.operationId)}>
          {operations.map((op) => (
            <section key={op.operationId} id={op.operationId}>
              {op.summary}
            </section>
          ))}
        </DocsOperationStream>
      </DocsScrollProvider>
    )
    expect(document.getElementById('op-17')).toBeInTheDocument()
    expect(document.getElementById('op-19')).toBeInTheDocument()
  })
})
