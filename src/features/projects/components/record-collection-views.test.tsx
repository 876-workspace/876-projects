/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'
import {
  RecordCollectionFooter,
  RecordCollectionViews,
} from './record-collection-views.js'
import {
  readRecordView,
  recordDateKey,
  recordPageHref,
} from './record-view-query.js'

vi.mock('./record-list.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./record-list.js')>()),
  ProjectsRecordList: () => <p>Shared table</p>,
}))
const fields = [
  { key: 'renewal', label: 'Renewal', fieldType: 'date' },
  { key: 'city', label: 'City', fieldType: 'text' },
]
const statuses: CustomModuleStatus[] = [
  { key: 'done', label: 'Done', category: 'done', position: 2 },
  { key: 'open', label: 'Open', category: 'open', position: 1 },
]
function record(
  id: string,
  title: string,
  statusKey: string,
  values: CustomModuleRecord['values']
): CustomModuleRecord {
  return {
    id,
    moduleId: 'module',
    projectId: 'prj',
    title,
    statusKey,
    values,
    object: 'projects.custom-module-record',
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }
}
const records = [
  record('a/1', 'Alpha', 'open', { renewal: '2026-09-05', city: 'Kingston' }),
  record('b', 'Bravo', 'done', { renewal: '2026-09-07', city: 'Montego Bay' }),
  record('c', 'Charlie', 'unmapped', { renewal: '2026-09-31' }),
]
const defaults = {
  records,
  statuses,
  fields,
  hrefBase: '/m/vendors',
  collectionPath: '/projects/prj/m/vendors',
  hasMore: false,
}
afterEach(cleanup)

describe('Custom dataset layouts', () => {
  it('keeps the existing table and hides unselected properties from Gallery and list', () => {
    const base = render(
      <RecordCollectionViews
        {...defaults}
        config={readRecordView({}, fields)}
        filters={{}}
      />
    )
    expect(screen.getByText('Shared table')).toBeTruthy()
    for (const view of ['gallery', 'list']) {
      base.rerender(
        <RecordCollectionViews
          {...defaults}
          config={readRecordView({ view, show: 'city' }, fields)}
          filters={{ view, show: 'city' }}
        />
      )
      expect(screen.getByText('Kingston')).toBeTruthy()
      expect(screen.queryByText('Renewal')).toBeNull()
      expect(
        screen.getByRole('link', { name: 'Alpha' }).getAttribute('href')
      ).toBe('/m/vendors/a%2F1')
    }
  })
  it('groups by configured status order and does not drop records with unknown status', () => {
    const filters = { view: 'board' }
    render(
      <RecordCollectionViews
        {...defaults}
        config={readRecordView(filters, fields)}
        filters={filters}
      />
    )
    expect(
      screen.getAllByRole('heading').map((heading) => heading.textContent)
    ).toEqual(['Open 1', 'Done 1', 'Other status 1'])
    expect(screen.getByRole('link', { name: 'Charlie' })).toBeTruthy()
  })
  it('lays out validated dates and does not coerce malformed dates into the next month', () => {
    const filters = {
      view: 'calendar',
      dateField: 'renewal',
      month: '2026-09',
      after: 'cursor',
    }
    const page = render(
      <RecordCollectionViews
        {...defaults}
        config={readRecordView(filters, fields)}
        filters={filters}
      />
    )
    expect(screen.getByRole('heading', { name: 'September 2026' })).toBeTruthy()
    expect(screen.getByText(/1 without a date/)).toBeTruthy()
    expect(
      within(screen.getByRole('table')).getByRole('link', { name: 'Alpha' })
    ).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Charlie' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Next month' }).getAttribute('href')
    ).toContain('after=cursor')
    page.rerender(
      <RecordCollectionViews
        {...defaults}
        config={readRecordView(
          { view: 'timeline', dateField: 'renewal' },
          fields
        )}
        filters={{}}
      />
    )
    expect(screen.getByRole('heading', { name: 'No date' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Charlie' })).toBeTruthy()
    expect(recordDateKey(records[2], 'renewal')).toBeNull()
  })
  it('states that the chart only counts the authorized loaded page', () => {
    render(
      <RecordCollectionViews
        {...defaults}
        config={readRecordView({ view: 'chart' }, fields)}
        filters={{}}
      />
    )
    expect(
      screen.getByRole('heading', { name: 'Records by status on this page' })
    ).toBeTruthy()
    expect(
      screen.getByRole('meter', { name: 'Open' }).getAttribute('value')
    ).toBe('1')
  })
  it('preserves layout, sorting and filters in page links and drops incompatible cursors', () => {
    const filters = {
      view: 'board',
      sort: 'title',
      status: 'open',
      q: 'alpha',
      after: 'old',
    }
    render(
      <RecordCollectionFooter
        {...defaults}
        config={readRecordView(filters, fields)}
        filters={filters}
        hasMore
        totalCount={25}
      />
    )
    const previous = screen
      .getByRole('link', { name: 'Previous page' })
      .getAttribute('href')!
    const next = screen
      .getByRole('link', { name: 'Next page' })
      .getAttribute('href')!
    expect(previous).toContain('before=a%2F1')
    expect(previous).not.toContain('after=')
    expect(next).toContain('view=board&sort=title&status=open&q=alpha&after=c')
    expect(
      recordPageHref('/m/vendors', { after: 'old', before: 'older', q: 'a' })
    ).toBe('/m/vendors?q=a')
    expect(
      readRecordView(
        { view: 'nope', sort: 'bad', show: 'unavailable', dateField: 'city' },
        fields
      )
    ).toMatchObject({
      view: 'table',
      sort: 'newest',
      visible: [],
      dateField: '',
    })
  })
})
