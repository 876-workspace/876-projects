/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  listCaptures: vi.fn(),
  listProjects: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    captures: { list: mocks.listCaptures },
    projects: { list: mocks.listProjects },
  },
}))

import { CapturesData } from './captures-data.js'

afterEach(cleanup)

describe('CapturesData', () => {
  beforeEach(() => {
    mocks.context.mockResolvedValue({ orgId: 'org_1' })
    mocks.listProjects.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.listCaptures.mockResolvedValue({
      data: {
        data: [
          {
            id: 'cap_1',
            title: 'Speed up mobile inbox triage',
            body: 'Allow one-tap promotion',
            status: 'inbox',
            projectId: 'prj_core',
          },
        ],
      },
      error: null,
    })
  })

  it('renders desktop columns and phone roles through DataTable', async () => {
    const { container } = render(await CapturesData({}))

    const table = screen.getByRole('table')
    expect(
      within(table).getByText('Speed up mobile inbox triage')
    ).toBeInTheDocument()
    expect(within(table).getByText('prj_core')).toBeInTheDocument()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(phoneRow.querySelector('.ds-mrow-lead')).toHaveTextContent(
      'Speed up mobile inbox triage'
    )
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'inbox'
    )
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
      'prj_core'
    )
  })

  it('renders the empty state in desktop and phone views', async () => {
    mocks.listCaptures.mockResolvedValue({ data: { data: [] }, error: null })
    const { container } = render(await CapturesData({}))

    expect(
      within(screen.getByRole('table')).getByText('No captures')
    ).toBeInTheDocument()
    expect(
      within(
        container.querySelector('[data-slot="data-table-rows"]') as HTMLElement
      ).getByText('No captures')
    ).toBeInTheDocument()
  })
})
