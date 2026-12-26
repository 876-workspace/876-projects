import { describe, expect, it } from 'vitest'

import { LIST_VIEW_PATHS } from '../list-views.js'
import { RESOURCE_VIEWS } from './resources/index.js'
import { validateDefinition } from './registry.js'

describe('list view resources', () => {
  const resources = Object.values(RESOURCE_VIEWS)

  it('covers every list this API stores views for', () => {
    expect(Object.keys(RESOURCE_VIEWS).sort()).toEqual(
      Object.keys(LIST_VIEW_PATHS).sort()
    )
  })

  it('has valid standard views with a default among them', () => {
    for (const resource of resources) {
      expect(resource.systemViewsById[resource.defaultView]).toBeDefined()
      for (const view of resource.systemViews)
        expect(validateDefinition(resource, view.definition).valid).toBe(true)
    }
  })

  it('can sort by every field it says is sortable', () => {
    for (const resource of resources)
      for (const field of resource.sortable ?? [])
        expect(resource.fieldsById[field]).toBeDefined()
  })
})
