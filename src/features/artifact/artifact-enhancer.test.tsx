// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { RichDoc } from '@876/projects/richdoc'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ArtifactEnhancer } from './artifact-enhancer.js'
import { RichDocReader } from '../richdoc/reader.js'

const DOC = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_art1',
      type: 'interactive-html',
      data: {
        artifactId: 'art_first0001',
        artifactVersion: 2,
        title: 'First viz',
        description: 'First description',
      },
    },
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'After' }] },
    },
  ],
} as unknown as RichDoc

describe('ArtifactEnhancer', () => {
  it('keeps an artifact mounted when an equivalent document is refreshed', async () => {
    const resolve = vi.fn(async () => ({
      available: true,
      title: 'First viz',
      description: 'First description',
      fallbackText: 'Fallback',
    }))
    const embedUrl = (id: string, version: number) => `/embed/${id}/${version}`
    const reader = <RichDocReader value={DOC} />
    const tree = (value: RichDoc) => (
      <ArtifactEnhancer value={value} resolve={resolve} embedUrl={embedUrl}>
        {reader}
      </ArtifactEnhancer>
    )
    const view = render(tree(DOC))
    await screen.findByTitle('First viz')
    view.rerender(tree(structuredClone(DOC)))
    await Promise.resolve()
    expect(await screen.findByTitle('First viz')).toBeInTheDocument()
  })
  it('mounts a live frame for available pins', async () => {
    const resolve = vi.fn(async () => ({
      available: true,
      title: 'First viz',
      description: 'First description',
      fallbackText: 'Static fallback.',
    }))
    render(
      <ArtifactEnhancer
        value={DOC}
        resolve={resolve}
        embedUrl={(id, version) => `/embed/${id}/${version}`}
      >
        <RichDocReader value={DOC} />
      </ArtifactEnhancer>
    )
    const iframe = (await screen.findByTitle(
      'First viz',
      {},
      { timeout: 3000 }
    )) as HTMLIFrameElement
    expect(iframe.getAttribute('src')).toBe('/embed/art_first0001/2')
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(resolve).toHaveBeenCalledWith('art_first0001', 2)
    expect(screen.getByText('After')).toBeInTheDocument()
  })

  it('renders the stored fallback for unavailable pins', async () => {
    render(
      <ArtifactEnhancer
        value={DOC}
        resolve={async () => ({
          available: false,
          title: 'First viz',
          description: '',
          fallbackText: 'Stored fallback text.',
        })}
        embedUrl={(id, version) => `/embed/${id}/${version}`}
      >
        <RichDocReader value={DOC} />
      </ArtifactEnhancer>
    )
    expect(
      await screen.findByText('Stored fallback text.', {}, { timeout: 3000 })
    ).toBeInTheDocument()
  })

  it('renders a titled open link when resolution fails', async () => {
    render(
      <ArtifactEnhancer
        value={DOC}
        resolve={async () => null}
        embedUrl={(id, version) => `/embed/${id}/${version}`}
      >
        <RichDocReader value={DOC} />
      </ArtifactEnhancer>
    )
    const link = (await screen.findByRole(
      'link',
      { name: 'Open artifact' },
      { timeout: 3000 }
    )) as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('/embed/art_first0001/2')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(screen.getByText('First viz')).toBeInTheDocument()
    expect(
      screen.getByText('This artifact could not be loaded.')
    ).toBeInTheDocument()
  })

  it('renders the open link when the resolver rejects', async () => {
    render(
      <ArtifactEnhancer
        value={DOC}
        resolve={async () => {
          throw new Error('network down')
        }}
        embedUrl={(id, version) => `/embed/${id}/${version}`}
      >
        <RichDocReader value={DOC} />
      </ArtifactEnhancer>
    )
    expect(
      await screen.findByRole(
        'link',
        { name: 'Open artifact' },
        { timeout: 3000 }
      )
    ).toBeInTheDocument()
  })

  it('unmounts live frames when the document no longer pins them', async () => {
    const resolve = vi.fn(async () => ({
      available: true,
      title: 'First viz',
      description: 'First description',
      fallbackText: 'Static fallback.',
    }))
    const embedUrl = (id: string, version: number) => `/embed/${id}/${version}`
    const plain = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'After' }] },
        },
      ],
    } as unknown as RichDoc
    const rendered = render(
      <ArtifactEnhancer value={DOC} resolve={resolve} embedUrl={embedUrl}>
        <RichDocReader value={DOC} />
      </ArtifactEnhancer>
    )
    await screen.findByTitle('First viz', {}, { timeout: 3000 })
    rendered.rerender(
      <ArtifactEnhancer value={plain} resolve={resolve} embedUrl={embedUrl}>
        <RichDocReader value={plain} />
      </ArtifactEnhancer>
    )
    expect(screen.queryByTitle('First viz')).toBeNull()
    expect(rendered.container.querySelector('iframe')).toBeNull()
    expect(screen.getByText('After')).toBeInTheDocument()
  })

  it('leaves static output untouched without a resolver', () => {
    const { container } = render(
      <ArtifactEnhancer
        value={DOC}
        embedUrl={(id, version) => `/embed/${id}/${version}`}
      >
        <RichDocReader value={DOC} />
      </ArtifactEnhancer>
    )
    expect(container.querySelector('iframe')).toBeNull()
    expect(container.textContent).toContain('Open artifact')
  })
})
