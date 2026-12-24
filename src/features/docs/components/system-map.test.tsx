/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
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
