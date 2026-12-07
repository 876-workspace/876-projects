/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

import { ProjectsRecordList } from './record-list.js'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'

afterEach(cleanup)

describe('ProjectsRecordList', () => {
  const statuses: CustomModuleStatus[] = [
    {
      key: 'in-review',
      label: 'In review',
      category: 'in-progress',
      position: 0,
    },
  ]
  const columns = [
    { fieldKey: 'owner', label: 'Owner' },
    { fieldKey: 'notes', label: 'Notes' },
  ]
  const records: CustomModuleRecord[] = [
    {
      object: 'projects.custom-module-record',
      id: 'rec_1',
      moduleId: 'mod_1',
      projectId: null,
      title: 'Vendor contract',
      statusKey: 'in-review',
      values: { owner: 'Ada Lovelace', notes: 'Pending legal' },
      createdAt: 1_700_000_000,
      updatedAt: 1_700_000_000,
    },
  ]

  it('renders desktop columns and phone roles with links', () => {
    const { container } = render(
      <ProjectsRecordList
        records={records}
        statuses={statuses}
        columns={columns}
        hrefBase="/m/vendors"
      />
    )

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Vendor contract' })
    ).toHaveAttribute('href', '/m/vendors/rec_1')
    expect(within(table).getByText('In review')).toBeInTheDocument()
    expect(within(table).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(table).getByText('Pending legal')).toBeInTheDocument()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'Vendor contract' }
      )
    ).toHaveAttribute('href', '/m/vendors/rec_1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'In review'
    )
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
      'Ada Lovelace'
    )
  })

  it('renders the empty state in desktop and phone views', () => {
    const { container } = render(
      <ProjectsRecordList records={[]} hrefBase="/m/vendors" />
    )

    expect(
      within(screen.getByRole('table')).getByText('No records yet')
    ).toBeInTheDocument()
    expect(
      within(
        container.querySelector('[data-slot="data-table-rows"]') as HTMLElement
      ).getByText('No records yet')
    ).toBeInTheDocument()
  })
})
