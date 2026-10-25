// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { RichDoc } from '@876/projects/richdoc'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/client/references', () => ({
  createReferenceResolver: () => undefined,
}))
vi.mock('@/lib/client/plan-artifacts', () => ({
  artifactContentUrl: (projectId: string, ref: string, version: number) =>
    `/api/projects/${projectId}/plan-artifacts/${ref}/versions/${version}/content`,
  planArtifactsClient: { resolve: vi.fn() },
}))
import { planArtifactsClient } from '@/lib/client/plan-artifacts'

import { RichDocView } from './richdoc-view.js'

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
  ],
} as unknown as RichDoc

const mockResolve = vi.mocked(planArtifactsClient.resolve)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('RichDocView artifact embeds', () => {
  it('mounts a same-origin frame for available pins', async () => {
    mockResolve.mockResolvedValue({
      data: {
        object: 'projects.plan-artifact-resolution',
        artifactId: 'art_first0001',
        version: 2,
        status: 'active',
        available: true,
        title: 'First viz',
        description: 'First description',
        fallbackText: 'Static fallback.',
        contentHash: 'a'.repeat(64),
      },
      error: null,
    })
    render(<RichDocView value={DOC} projectId="prj_1" />)
    const iframe = (await screen.findByTitle(
      'First viz',
      {},
      { timeout: 3000 }
    )) as HTMLIFrameElement
    expect(iframe.getAttribute('src')).toBe(
      '/api/projects/prj_1/plan-artifacts/art_first0001/versions/2/content'
    )
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(mockResolve).toHaveBeenCalledWith('prj_1', 'art_first0001', 2)
  })

  it('keeps the stored fallback for unavailable pins', async () => {
    mockResolve.mockResolvedValue({
      data: {
        object: 'projects.plan-artifact-resolution',
        artifactId: 'art_first0001',
        version: 2,
        status: 'revoked',
        available: false,
        title: 'First viz',
        description: '',
        fallbackText: 'Stored fallback text.',
        contentHash: null,
      },
      error: null,
    })
    render(<RichDocView value={DOC} projectId="prj_1" />)
    expect(
      await screen.findByText('Stored fallback text.', {}, { timeout: 3000 })
    ).toBeInTheDocument()
  })

  it('renders static output without a project scope', () => {
    const { container } = render(<RichDocView value={DOC} />)
    expect(container.querySelector('iframe')).toBeNull()
    expect(mockResolve).not.toHaveBeenCalled()
  })
})
