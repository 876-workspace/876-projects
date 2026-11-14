import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PLAN_DOCUMENT_KINDS } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { PlanDocuments } from './plan-documents.js'

vi.mock('@/lib/client/plans', () => ({
  plansClient: { documents: { get: vi.fn() } },
}))

const runbook = {
  id: 'doc_1',
  planId: 'plan_1',
  kind: 'runbook' as const,
  path: 'runbook.md',
  title: 'Delivery steps',
  byteSize: 24,
  updatedAt: 1700000000,
}
const get = vi.mocked(plansClient.documents.get)

beforeEach(() => {
  get.mockReset()
  get.mockResolvedValue({
    data: { ...runbook, body: '## Start\n\nRead **carefully**.' },
    error: null,
  })
})

describe('PlanDocuments', () => {
  it('groups a runbook and two research documents in kind order with titles and paths', () => {
    const documents = [
      {
        ...runbook,
        id: 'doc_2',
        kind: 'research' as const,
        title: 'First study',
        path: 'research/first.md',
      },
      runbook,
      {
        ...runbook,
        id: 'doc_3',
        kind: 'research' as const,
        title: 'Second study',
        path: 'research/second.md',
      },
    ]
    render(
      <PlanDocuments projectId="prj_1" planId="plan_1" documents={documents} />
    )
    const section = screen.getByRole('region', { name: 'Documents' })
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual(['Runbook', 'Research'])
    expect(within(section).getAllByRole('listitem')).toHaveLength(3)
    for (const document of documents) {
      expect(
        within(section).getByText(document.title).closest('details')
      ).toHaveAttribute('id', document.id)
      expect(within(section).getByText(document.title)).toBeInTheDocument()
      expect(within(section).getByText(document.path)).toBeInTheDocument()
    }
    expect(get).not.toHaveBeenCalled()
  })

  it('uses all six exact labels in the prescribed order', () => {
    render(
      <PlanDocuments
        projectId="prj_1"
        planId="plan_1"
        documents={PLAN_DOCUMENT_KINDS.toReversed().map((kind) => ({
          ...runbook,
          id: kind,
          kind,
          path: `${kind}.md`,
        }))}
      />
    )
    expect(
      screen
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual([
      'Runbook',
      'Guidance',
      'Research',
      'Verification',
      'Reference',
      'Other file',
    ])
  })

  it('renders no Documents section for a Plan without documents', () => {
    const { container } = render(
      <PlanDocuments projectId="prj_1" planId="plan_1" documents={[]} />
    )
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByText('Documents')).not.toBeInTheDocument()
    expect(get).not.toHaveBeenCalled()
  })

  it('loads a selected body once, renders Markdown, and reuses it after reopening', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <PlanDocuments projectId="prj_1" planId="plan_1" documents={[runbook]} />
    )
    const summary = container.querySelector('summary')!
    expect(get).not.toHaveBeenCalled()
    await user.click(summary)
    expect(await screen.findByRole('heading', { name: 'Start' })).toBeVisible()
    expect(container.querySelector('strong')).toHaveTextContent('carefully')
    expect(get).toHaveBeenCalledExactlyOnceWith('prj_1', 'plan_1', 'runbook.md')
    await user.click(summary)
    await user.click(summary)
    expect(screen.getByRole('heading', { name: 'Start' })).toBeVisible()
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('does not duplicate an in-flight body read when toggled repeatedly', async () => {
    let resolve!: (
      value: Awaited<ReturnType<typeof plansClient.documents.get>>
    ) => void
    get.mockReturnValue(
      new Promise((done) => {
        resolve = done
      })
    )
    const { container } = render(
      <PlanDocuments projectId="prj_1" planId="plan_1" documents={[runbook]} />
    )
    const details = container.querySelector('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))
    details.open = false
    fireEvent(details, new Event('toggle'))
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(get).toHaveBeenCalledTimes(1)
    await act(async () =>
      resolve({ data: { ...runbook, body: 'Loaded' }, error: null })
    )
    expect(await screen.findByText('Loaded')).toBeVisible()
  })

  it('renders non-Markdown files as literal preformatted text', async () => {
    const document = { ...runbook, kind: 'other' as const, path: 'example.txt' }
    get.mockResolvedValue({
      data: { ...document, body: '<script>test</script>\n**literal**' },
      error: null,
    })
    const { container } = render(
      <PlanDocuments projectId="prj_1" planId="plan_1" documents={[document]} />
    )
    await userEvent.click(container.querySelector('summary')!)
    expect(await screen.findByText(/literal/)).toHaveProperty('tagName', 'PRE')
    expect(container.querySelector('pre')).toHaveTextContent(
      '<script>test</script> **literal**'
    )
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('strong')).toBeNull()
  })

  it.each(['runbook.md', 'empty.txt'])(
    'shows the exact empty-body copy for %s',
    async (path) => {
      get.mockResolvedValue({
        data: { ...runbook, path, body: '' },
        error: null,
      })
      const { container } = render(
        <PlanDocuments
          projectId="prj_1"
          planId="plan_1"
          documents={[{ ...runbook, path }]}
        />
      )
      await userEvent.click(container.querySelector('summary')!)
      expect(await screen.findByText('This file is empty.')).toBeVisible()
    }
  )

  it('keeps a failed read local and retries on reopening', async () => {
    get.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/plan-document-not-found',
        message: 'Unavailable.',
      },
    })
    const user = userEvent.setup()
    const { container } = render(
      <PlanDocuments projectId="prj_1" planId="plan_1" documents={[runbook]} />
    )
    const summary = container.querySelector('summary')!
    await user.click(summary)
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable.')
    expect(
      screen.getByRole('heading', { name: 'Documents' })
    ).toBeInTheDocument()
    await user.click(summary)
    await user.click(summary)
    expect(await screen.findByRole('heading', { name: 'Start' })).toBeVisible()
    expect(get).toHaveBeenCalledTimes(2)
  })
})
