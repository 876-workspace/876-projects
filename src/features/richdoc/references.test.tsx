// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { RichDoc } from '@876/projects/richdoc'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { RichDocReader } from './reader.js'
import { ReferenceChip, ReferenceEnhancer } from './references.js'

const DOC = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_ref1',
      type: 'reference',
      data: {
        targetType: 'issue',
        targetId: 'iss_9',
        fallback: { title: 'Login bug', summary: 'Stored summary' },
      },
    },
  ],
} as unknown as RichDoc

describe('ReferenceChip', () => {
  it('renders the stored fallback before resolution settles', () => {
    let release!: (value: null) => void
    const pending = new Promise<null>((resolve) => {
      release = resolve
    })
    render(
      <ReferenceChip
        targetType="issue"
        targetId="iss_9"
        fallbackTitle="Login bug"
        resolve={() => pending}
      />
    )
    expect(screen.getByText('Login bug')).toBeInTheDocument()
    expect(screen.queryByText('Unavailable')).toBeNull()
    release(null)
  })

  it('shows the live target with link and status', async () => {
    const resolve = vi.fn(async () => ({
      title: 'PRJ-9 · Login bug',
      url: '/issues/iss_9',
      status: 'in-progress',
    }))
    render(
      <ReferenceChip
        targetType="issue"
        targetId="iss_9"
        fallbackTitle="Login bug"
        resolve={resolve}
      />
    )
    const link = await screen.findByRole('link', { name: 'PRJ-9 · Login bug' })
    expect(link).toHaveAttribute('href', '/issues/iss_9')
    expect(screen.getByText('in-progress')).toBeInTheDocument()
  })

  it('keeps the fallback with an unavailable state on null', async () => {
    render(
      <ReferenceChip
        targetType="issue"
        targetId="iss_gone"
        fallbackTitle="Old bug"
        fallbackSummary="Stored summary"
        resolve={async () => null}
      />
    )
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.getByText('Old bug')).toBeInTheDocument()
    expect(screen.getByText('Stored summary')).toBeInTheDocument()
  })

  it('treats resolver rejections as unavailable', async () => {
    render(
      <ReferenceChip
        targetType="run"
        targetId="run_1"
        fallbackTitle="Seed run"
        resolve={async () => {
          throw new Error('boom')
        }}
      />
    )
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.queryByText('boom')).toBeNull()
  })

  it('never resolves software entities without a catalog', async () => {
    const resolve = vi.fn(async () => ({
      title: 'Live title',
    }))
    render(
      <ReferenceChip
        targetType="software-entity"
        targetId="swe_1"
        fallbackTitle="Auth service"
        resolve={resolve}
      />
    )
    await waitFor(() => expect(resolve).not.toHaveBeenCalled())
    expect(screen.getByText('Auth service')).toBeInTheDocument()
  })
})

describe('ReferenceEnhancer', () => {
  it('hydrates static reference spans into live chips', async () => {
    const resolve = vi.fn(async () => ({
      title: 'PRJ-9 · Login bug',
      url: '/issues/iss_9',
    }))
    render(
      <ReferenceEnhancer value={DOC} resolve={resolve}>
        <RichDocReader value={DOC} />
      </ReferenceEnhancer>
    )
    expect(screen.getByText('Login bug')).toBeInTheDocument()
    const link = await screen.findByRole('link', { name: 'PRJ-9 · Login bug' })
    expect(link).toHaveAttribute('href', '/issues/iss_9')
    expect(resolve).toHaveBeenCalledWith('issue', 'iss_9')
  })

  it('leaves static fallbacks untouched without a resolver', () => {
    const { container } = render(
      <ReferenceEnhancer value={DOC}>
        <RichDocReader value={DOC} />
      </ReferenceEnhancer>
    )
    expect(screen.getByText('Login bug')).toBeInTheDocument()
    expect(container.querySelector('.rd-chip')).toBeNull()
  })
})
