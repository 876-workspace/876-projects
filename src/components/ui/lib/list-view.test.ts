import { describe, expect, it } from 'vitest'

import { resolveListView } from './list-view.js'

describe('resolveListView', () => {
  it('defaults to table when the param is absent or unsupported', () => {
    expect(resolveListView(undefined)).toBe('table')
    expect(resolveListView('grid')).toBe('table')
  })

  it('accepts a supported view', () => {
    expect(resolveListView('list')).toBe('list')
    expect(resolveListView('cards')).toBe('cards')
  })

  it('rejects a view outside the caller-provided option set', () => {
    expect(resolveListView('cards', ['table', 'list'])).toBe('table')
  })
})
