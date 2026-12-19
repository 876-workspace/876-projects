import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PhoneRecordList } from './phone-record-list'
import type { PhoneRowDefinition } from './types'

type Row = { id: string; name: string }

const definition: PhoneRowDefinition<Row> = {
  key: (row) => row.id,
  href: (row) => `/customers/${row.id}`,
  primary: (row) => row.name,
  secondary: () => ['Business'],
  actions: (row) =>
    row.id === 'a'
      ? [{ label: 'Record payment', href: '/pay', swipe: true }]
      : [],
}

const rows: Row[] = [
  { id: 'a', name: 'Acme Ltd' },
  { id: 'b', name: 'Bolt Co' },
]

let observed: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []
let margins: string[] = []

afterEach(() => {
  vi.unstubAllGlobals()
  observed = []
  margins = []
})

function stubObserver() {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        callback: (entries: Array<{ isIntersecting: boolean }>) => void,
        options: { rootMargin: string }
      ) {
        observed.push(callback)
        margins.push(options.rootMargin)
      }
      observe() {}
      disconnect() {}
    }
  )
}

describe('PhoneRecordList', () => {
  it('shows a row skeleton while the first page loads', () => {
    const { container } = render(
      <PhoneRecordList rows={[]} definition={definition} loading />
    )
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
    expect(
      container.querySelectorAll(
        '[data-slot="phone-record-list-skeleton"] > div'
      )
    ).toHaveLength(8)
  })

  it('shows the empty state centred under the header', () => {
    render(
      <PhoneRecordList
        rows={[]}
        definition={definition}
        emptyState={<p>No customers yet</p>}
      />
    )
    const empty = screen.getByText('No customers yet').parentElement!
    expect(empty.className).toContain('pt-12')
  })

  it('renders rows with the primary action first and More last, and no table or pager', () => {
    render(<PhoneRecordList rows={rows} definition={definition} />)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    const [first, second] = screen.getAllByRole('listitem')
    const labels = (item: HTMLElement) =>
      [...item.querySelectorAll('[data-slot="swipe-row-actions"] > *')].map(
        (node) => node.textContent
      )
    expect(labels(first!)).toEqual(['Record payment', 'More'])
    expect(labels(second!)).toEqual(['More'])
  })

  it('loads more when the sentinel comes within 400px, and from the button', () => {
    stubObserver()
    const onLoadMore = vi.fn()
    render(
      <PhoneRecordList
        rows={rows}
        definition={definition}
        hasMore
        onLoadMore={onLoadMore}
      />
    )
    expect(margins).toEqual(['0px 0px 400px 0px'])
    act(() => observed[0]!([{ isIntersecting: true }]))
    expect(onLoadMore).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(onLoadMore).toHaveBeenCalledTimes(2)
  })

  it('offers a retry when the next page fails', () => {
    const onLoadMore = vi.fn()
    render(
      <PhoneRecordList
        rows={rows}
        definition={definition}
        hasMore
        loadMoreError="Network down"
        onLoadMore={onLoadMore}
      />
    )
    expect(screen.getByRole('alert').textContent).toContain('Network down')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('opens the action sheet with Open, the row actions and Copy link', async () => {
    render(<PhoneRecordList rows={rows} definition={definition} />)
    const [first] = screen.getAllByRole('listitem')
    fireEvent.click(
      first!.querySelector('[data-slot="swipe-row-actions"] button')!
    )
    const menu = await screen.findByRole('menu', { name: 'Record actions' })
    expect(
      [...menu.querySelectorAll('[role="menuitem"]')].map(
        (item) => item.textContent
      )
    ).toEqual(['Open', 'Record payment', 'Copy link'])
  })

  it('can draw rows without swipe actions, with a chevron', () => {
    const { container } = render(
      <PhoneRecordList
        rows={rows}
        definition={{ ...definition, actions: undefined, chevron: true }}
        swipe={false}
        rowClassName="row-extra"
      />
    )
    expect(container.querySelector('[data-slot="swipe-row"]')).toBeNull()
    expect(
      container.querySelectorAll('[data-slot="phone-record-row-chevron"]')
    ).toHaveLength(2)
    expect(container.querySelectorAll('li.row-extra')).toHaveLength(2)
  })

  it('loads on scroll only, with Load more after a failure', () => {
    stubObserver()
    const onLoadMore = vi.fn()
    const { rerender } = render(
      <PhoneRecordList
        rows={rows}
        definition={definition}
        hasMore
        onLoadMore={onLoadMore}
        loadMoreButton="on-error"
        loadMargin="600px 0px"
      />
    )
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
    expect(margins).toEqual(['600px 0px'])
    act(() => observed[0]!([{ isIntersecting: true }]))
    expect(onLoadMore).toHaveBeenCalledTimes(1)
    rerender(
      <PhoneRecordList
        rows={rows}
        definition={definition}
        hasMore
        onLoadMore={onLoadMore}
        loadMoreButton="on-error"
        loadMoreError="Network down"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(onLoadMore).toHaveBeenCalledTimes(2)
  })
})
