// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Label } from '@876/projects/contracts'

import { LabelsTable } from './labels-list.js'

function makeLabel(overrides?: Partial<Label>): Label {
  return {
    object: 'projects.label',
    id: 'lbl_bug',
    tenantId: 'tenant_1',
    name: 'bug',
    color: '#e5484d',
    description: 'Crashes and broken behavior',
    createdAt: 1700000000,
    updatedAt: 1700000000,
    ...overrides,
  }
}

const bugLabel = makeLabel()
const enhancementLabel = makeLabel({
  id: 'lbl_enhancement',
  name: 'enhancement',
  color: '#3e9b4f',
  description: 'New capabilities and improvements',
})
const docsLabel = makeLabel({
  id: 'lbl_docs',
  name: 'docs',
  color: '#3e63dd',
  description: null,
})

const labels = [bugLabel, enhancementLabel, docsLabel]

function mobileList(container: HTMLElement): HTMLElement {
  const list = container.querySelector('ul')
  if (!list) throw new Error('Expected a mobile list')
  return list as HTMLElement
}

describe('LabelsTable', () => {
  afterEach(cleanup)

  it('list, with labels, renders one mobile row per label', () => {
    const { container } = render(<LabelsTable labels={labels} />)

    expect(mobileList(container).querySelectorAll(':scope > li')).toHaveLength(
      3
    )
  })

  it('row, with an empty description, falls back to an em dash in the table', () => {
    const emptyDescription = makeLabel({
      id: 'lbl_empty',
      name: 'chore',
      color: '#8b8d98',
      description: '',
    })

    render(<LabelsTable labels={[emptyDescription]} />)

    const table = screen.getByRole('table')

    expect(within(table).getByText('—')).toBeInTheDocument()
  })
})
