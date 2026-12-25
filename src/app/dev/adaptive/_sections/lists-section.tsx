'use client'

import { Card } from '@/design-system/data/card'
import { CycleList } from '@/features/projects/components/cycle-list'
import {
  CycleListTable,
  type CycleListRow,
} from '@/features/projects/components/cycle-list-table'
import { ProjectsLabelsTable } from '@/features/projects/components/labels-table'
import type { Label } from '@876/projects/contracts'

import { TableDemo } from './table-demo'

const STATUSES = ['active', 'upcoming', 'completed'] as const

/** Twenty-four cycles with long names, across three projects. */
const CYCLES: CycleListRow[] = Array.from({ length: 24 }, (_, index) => ({
  id: `cycle-${index + 1}`,
  name:
    index % 5 === 0
      ? `Cycle ${index + 1}: move the Kingston warehouse checklist onto the shared delivery board`
      : `Cycle ${index + 1}`,
  href: '#',
  projectName: ['Delivery platform', 'Mobile app', 'Billing'][index % 3]!,
  status: STATUSES[index % 3]!,
  dateRange: `Jan ${(index % 28) + 1} → Feb ${(index % 28) + 1}`,
  progressLabel: `${index % 9}/${8 + (index % 4)}`,
}))

function label(
  id: string,
  name: string,
  color: string,
  extra: Partial<Label> = {}
): Label {
  return {
    object: 'projects.label',
    id,
    tenantId: 'gallery',
    name,
    color,
    description: null,
    isGroup: false,
    parentId: null,
    archivedAt: null,
    createdAt: 1767225600,
    updatedAt: 1767225600,
    ...extra,
  }
}

const LABELS: Label[] = [
  label('l-bug', 'Bug', '#e5484d', { description: 'Something is broken' }),
  label('l-docs', 'Documentation', '#0090ff'),
  label('g-area', 'Area', '#8e8c99', { isGroup: true }),
  label('l-web', 'Web', '#30a46c', { parentId: 'g-area' }),
  label('l-api', 'API', '#ffb224', { parentId: 'g-area' }),
]

/**
 * Projects lists on the adaptive `ResourceList` (Console D12), with fixture
 * data: the record table with every control, then the table on medium and
 * expanded, phone rows on compact, and the empty state.
 */
export function ListsSection({ resource }: { resource?: string }) {
  const empty = resource === 'empty'
  return (
    <section aria-labelledby="lists-heading" className="flex flex-col gap-6">
      <h2 id="lists-heading" className="text-heading text-fg">
        Lists
      </h2>
      <div data-testid="list-table" className="flex flex-col gap-2">
        <TableDemo />
      </div>
      <div data-testid="list-cycles" className="flex flex-col gap-2">
        <h3 className="text-body text-fg font-medium">Cycles</h3>
        <CycleList
          rows={empty ? [] : CYCLES}
          resetKey={empty ? 'empty' : 'all'}
          desktop={
            <Card className="px-card">
              <CycleListTable
                rows={empty ? [] : CYCLES}
                foldProject={false}
                foldStatus={false}
              />
            </Card>
          }
        />
      </div>
      <div data-testid="list-labels" className="flex flex-col gap-2">
        <h3 className="text-body text-fg font-medium">Labels</h3>
        <ProjectsLabelsTable labels={empty ? [] : LABELS} />
      </div>
    </section>
  )
}
