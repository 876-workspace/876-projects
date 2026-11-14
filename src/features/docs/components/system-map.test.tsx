/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { SystemMap } from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./docs-exhibit.js', () => ({
  DocsExhibit: ({ id }: { id: string }) => (
    <div data-testid={`exhibit-${id}`} />
  ),
}))

import { SystemMapView } from './system-map.js'

afterEach(cleanup)

function application(id: string, name: string, purpose: string | null) {
  return {
    entityId: id,
    projectId: 'prj_1',
    projectKey: 'PROJ',
    projectName: 'Projects',
    key: id,
    name,
    purpose,
    docDepth: 'outline' as const,
    parts: [
      {
        entityId: `${id}_svc`,
        kind: 'service' as const,
        key: `${id}-svc`,
        name: `${name} API`,
        summary: null,
      },
    ],
  }
}

function map(relations: SystemMap['relations']): SystemMap {
  return {
    object: 'projects.system-map',
    applications: [
      application('app_1', 'Console', 'Where people work.'),
      application('app_2', 'Billing', null),
    ],
    relations,
    endToEndWorkflows: [
      {
        entityId: 'wf_1',
        projectKey: 'PROJ',
        name: 'Invoice a client',
        applications: ['Console', 'Billing'],
      },
    ],
    truncated: false,
  }
}

describe('SystemMapView', () => {
  it('renders two Applications and one relation row', () => {
    render(
      <SystemMapView
        map={map([
          {
            fromEntityId: 'app_1',
            toEntityId: 'app_2',
            type: 'depends-on',
            crossProject: false,
          },
        ])}
      />
    )
    expect(screen.getByRole('heading', { name: 'System map' })).toBeVisible()
    expect(screen.getAllByText('Console').length).toBeGreaterThan(0)
    expect(screen.getByText('Where people work.')).toBeVisible()
    expect(screen.getByText('Not documented yet')).toBeVisible()
    expect(screen.getByText('Console API')).toBeVisible()
    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(within(rows[1]!).getByText('Billing')).toBeVisible()
    expect(within(rows[1]!).getByText('Console')).toBeVisible()
    expect(within(rows[1]!).getByText('depends-on')).toHaveAttribute('title')
    expect(screen.getByText('Invoice a client')).toBeVisible()
    expect(screen.getByTestId('exhibit-diagram.flow')).toBeInTheDocument()
  })

  it('shows In another project for a relation with a null target', () => {
    render(
      <SystemMapView
        map={map([
          {
            fromEntityId: 'app_1',
            toEntityId: null,
            type: 'calls',
            crossProject: true,
          },
        ])}
      />
    )
    expect(screen.getByText('In another project')).toBeVisible()
    expect(screen.queryByTestId('exhibit-diagram.flow')).toBeNull()
  })
})
