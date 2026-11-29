// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { createVisualPlanFixture, type RichDoc } from '@876/projects/richdoc'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { lazy } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RichDocReader } from '../richdoc/reader.js'
import { BlockEnhancer } from './block-enhancer.js'
import * as registry from './registry.js'

const overrides = vi.hoisted(() => ({ views: {} as Record<string, unknown> }))

vi.mock('./registry.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./registry.js')>()
  return {
    ...actual,
    BLOCK_VIEWS: new Proxy(actual.BLOCK_VIEWS, {
      get: (target, key) =>
        overrides.views[key as string] ?? target[key as keyof typeof target],
    }),
  }
})

const DOC = createVisualPlanFixture()

function tree(doc: RichDoc = DOC) {
  return (
    <BlockEnhancer value={doc}>
      <RichDocReader value={doc} headingAnchors />
    </BlockEnhancer>
  )
}

function host(container: HTMLElement, type: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`[data-block="${type}"]`)
  if (!el) throw new Error(`no ${type} block`)
  return el
}

afterEach(() => {
  overrides.views = {}
  cleanup()
  vi.restoreAllMocks()
})

describe('BlockEnhancer', () => {
  it('renders upgraded views from the document and hides only the static original', async () => {
    const { container } = render(tree())
    await waitFor(
      () =>
        expect(host(container, 'timeline')).toHaveAttribute(
          'data-upgraded',
          'true'
        ),
      { timeout: 5000 }
    )
    const timeline = host(container, 'timeline')
    expect(timeline.nextElementSibling).toHaveClass('rd-upgrade')
    expect(
      timeline.nextElementSibling?.querySelector('.ex-timeline')
    ).not.toBeNull()
    // The static markup is still in the DOM for print, export and recovery.
    expect(timeline.querySelector('ol.rd-timeline')).not.toBeNull()
  })

  it('leaves non-upgraded blocks untouched', async () => {
    const before = render(<RichDocReader value={DOC} headingAnchors />)
    const snapshot = new Map(
      [...before.container.querySelectorAll('.rd-doc > [data-block]')]
        .filter((el) => !registry.isUpgradeable(el.getAttribute('data-block')!))
        .map((el) => [el.id, el.outerHTML])
    )
    before.unmount()

    const { container } = render(tree())
    await waitFor(() =>
      expect(host(container, 'architecture')).toHaveAttribute('data-upgraded')
    )
    expect(snapshot.size).toBeGreaterThan(5)
    for (const [id, html] of snapshot) {
      const el = container.querySelector(`#${id}`)!
      expect(el.outerHTML).toBe(html)
      expect(el).not.toHaveAttribute('data-upgraded')
      expect(el.nextElementSibling).not.toHaveClass('rd-upgrade')
    }
  })

  it('keeps the static block visible when a view throws', async () => {
    const Broken = lazy(async () => ({
      default: () => {
        throw new Error('renderer exploded')
      },
    }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    overrides.views = { timeline: Broken }
    const { container } = render(tree())
    // Other types still upgrade, proving the failure is isolated.
    await waitFor(() =>
      expect(host(container, 'risk')).toHaveAttribute('data-upgraded', 'true')
    )
    const timeline = host(container, 'timeline')
    expect(timeline).not.toHaveAttribute('data-upgraded')
    expect(timeline.querySelector('ol.rd-timeline')).not.toBeNull()
    expect(timeline.nextElementSibling).toBeEmptyDOMElement()
  })

  it('keeps the static block when a chunk fails to load', async () => {
    const Missing = lazy(() => Promise.reject(new Error('ChunkLoadError')))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    overrides.views = { comparison: Missing }
    const { container } = render(tree())
    await waitFor(() =>
      expect(host(container, 'risk')).toHaveAttribute('data-upgraded', 'true')
    )
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(host(container, 'comparison')).not.toHaveAttribute('data-upgraded')
    expect(
      host(container, 'comparison').querySelector('.rd-compare-col')
    ).not.toBeNull()
  })

  it('does nothing for documents with no upgradeable blocks', () => {
    const plain = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Just text' }] },
        },
      ],
    } as unknown as RichDoc
    const { container } = render(tree(plain))
    expect(screen.getByText('Just text')).toBeInTheDocument()
    expect(container.querySelector('.rd-upgrade')).toBeNull()
  })

  it('is idempotent across equivalent refreshes', async () => {
    const view = render(tree())
    await waitFor(() =>
      expect(host(view.container, 'timeline')).toHaveAttribute('data-upgraded')
    )
    view.rerender(tree(structuredClone(DOC)))
    await waitFor(() =>
      expect(host(view.container, 'timeline')).toHaveAttribute('data-upgraded')
    )
    expect(view.container.querySelectorAll('.rd-upgrade')).toHaveLength(
      view.container.querySelectorAll('[data-upgraded="true"]').length
    )
  })
})
