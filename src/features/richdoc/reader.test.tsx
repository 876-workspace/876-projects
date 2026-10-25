import {
  createRichDocFullDoc,
  createRichDocSpikeDoc,
  createSequentialId,
} from '@876/projects/richdoc'
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RichDocReader } from './reader.js'
import { ReferenceChip, ReferenceEnhancer } from './references.js'

describe('RichDocReader', () => {
  it('renders static content without scripts', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('rd'))
    const { container } = render(<RichDocReader value={doc} />)
    expect(container.querySelector('article.rd-doc')).not.toBeNull()
    expect(screen.getByText(/Spike plan/)).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
  })

  it('renders hostile text inert', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('rd'))
    doc.blocks.unshift({
      id: 'blk_evil',
      type: 'paragraph',
      data: {
        content: [
          { type: 'text', text: '<script>alert(1)</script>' },
          {
            type: 'text',
            text: 'x',
            marks: [{ type: 'link', href: 'javascript:alert(1)' }],
          },
        ],
      },
    })
    const { container } = render(<RichDocReader value={doc} />)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull()
  })

  it('exposes reference hooks for enhancement', () => {
    const doc = createRichDocFullDoc(createSequentialId('rd'))
    const { container } = render(<RichDocReader value={doc} />)
    const span = container.querySelector(
      'span[data-target-type="issue"][data-target-id="iss_1"]'
    )
    expect(span).not.toBeNull()
    expect(span?.closest('[id^="rd-"]')).not.toBeNull()
  })
})

describe('ReferenceChip', () => {
  it('renders the fallback while resolving, then the live target', async () => {
    const doc = createRichDocSpikeDoc(createSequentialId('rd'))
    void doc
    const { container } = render(
      <ReferenceChip
        targetType="issue"
        targetId="iss_1"
        fallbackTitle="Login bug"
        resolve={async () => ({
          title: 'Login bug (renamed)',
          url: '/issues/iss_1',
          status: 'open',
        })}
      />
    )
    expect(screen.getByText('Login bug')).toBeInTheDocument()
    expect(await screen.findByText('Login bug (renamed)')).toBeInTheDocument()
    expect(container.querySelector('a[href="/issues/iss_1"]')).not.toBeNull()
    expect(screen.getByText('open')).toBeInTheDocument()
  })

  it('keeps the fallback with an unavailable state on null', async () => {
    render(
      <ReferenceChip
        targetType="run"
        targetId="run_9"
        fallbackTitle="Nightly run"
        fallbackSummary="Seeded summary."
        resolve={async () => null}
      />
    )
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.getByText('Nightly run')).toBeInTheDocument()
    expect(screen.getByText('Seeded summary.')).toBeInTheDocument()
  })

  it('treats resolver rejections as unavailable without leaking', async () => {
    render(
      <ReferenceChip
        targetType="issue"
        targetId="iss_1"
        fallbackTitle="Login bug"
        resolve={async () => {
          throw new Error('tenant-secret-XYZ')
        }}
      />
    )
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.queryByText(/tenant-secret/)).toBeNull()
  })

  it('renders software entities from the fallback without resolving', async () => {
    const resolve = async () => ({
      title: 'Should not be called',
    })
    render(
      <ReferenceChip
        targetType="software-entity"
        targetId="swe_7"
        fallbackTitle="Auth service"
        resolve={resolve}
      />
    )
    expect(screen.getByText('Auth service')).toBeInTheDocument()
    expect(screen.queryByText('Unavailable')).toBeNull()
    expect(screen.queryByText('Should not be called')).toBeNull()
  })
})

describe('ReferenceEnhancer', () => {
  it('hydrates static reference spans into live chips', async () => {
    const doc = createRichDocFullDoc(createSequentialId('rd'))
    render(
      <ReferenceEnhancer
        value={doc}
        resolve={async (targetType, targetId) =>
          targetType === 'issue' && targetId === 'iss_1'
            ? { title: 'Login bug (live)' }
            : null
        }
      >
        <RichDocReader value={doc} />
      </ReferenceEnhancer>
    )
    expect(await screen.findByText('Login bug (live)')).toBeInTheDocument()
    // The software-entity fallback stays as rendered statically.
    expect(screen.getByText('Auth service')).toBeInTheDocument()
  })
})
