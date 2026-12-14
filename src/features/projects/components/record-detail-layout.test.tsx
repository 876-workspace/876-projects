/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  arrangeDetailProperties,
  RecordDetailLayout,
} from './record-detail-layout.js'

afterEach(cleanup)
const properties = [
  { fieldKey: 'owner', label: 'Owner' },
  { fieldKey: 'renewal', label: 'Renewal date', fieldType: 'date' },
  { fieldKey: 'rate', label: 'Current rate' },
  { fieldKey: 'memo', label: 'Internal note' },
]
const definition = {
  pinned: ['owner'],
  hidden: ['memo'],
  groups: [
    {
      id: 'sidebar',
      title: 'Commercial',
      area: 'sidebar' as const,
      propertyKeys: ['renewal', 'removed'],
    },
  ],
}

describe('Record detail presentation', () => {
  it('renders pinned and sidebar properties, with new properties in the default section', () => {
    render(
      <RecordDetailLayout
        fields={properties}
        definition={definition}
        values={{
          owner: 'Raheem',
          renewal: 1800000000,
          rate: 0,
          memo: 'Hidden by layout only',
        }}
      />
    )
    expect(
      within(
        screen.getByRole('region', { name: 'Pinned properties' })
      ).getByText('Raheem')
    ).toBeTruthy()
    expect(
      within(
        screen.getByRole('complementary', { name: 'Detail panel' })
      ).getByText('Renewal date')
    ).toBeTruthy()
    expect(
      within(
        screen.getByRole('region', { name: 'Other properties' })
      ).getByText('0')
    ).toBeTruthy()
    expect(screen.queryByText('Hidden by layout only')).toBeNull()
  })
  it('ignores removed properties and avoids duplicate or empty groups', () => {
    const content = arrangeDetailProperties(properties, {
      ...definition,
      groups: [
        ...definition.groups,
        {
          id: 'main',
          title: 'Empty',
          area: 'main',
          propertyKeys: ['memo', 'owner'],
        },
      ],
    })
    expect(content.groups.map((group) => group.title)).toEqual([
      'Commercial',
      'Other properties',
    ])
    expect(content.pinned[0]?.fieldKey).toBe('owner')
  })
})
