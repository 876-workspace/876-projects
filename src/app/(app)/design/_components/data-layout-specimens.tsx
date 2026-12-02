'use client'

import { useState } from 'react'
import { ClipboardList, Folder } from '@/components/ui/icons'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
} from '@/components/patterns/list-filter-menu'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/design-system/data/accordion'
import {
  DetailCard,
  DetailCardBody,
  DetailCardFact,
  DetailCardFacts,
  DetailCardHeader,
  DetailCardHeadline,
  DetailCardIdBar,
  DetailCardSection,
} from '@/design-system/data/detail-card'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { HatchBar } from '@/design-system/data/hatch-bar'
import { InsightCard } from '@/design-system/data/insight-card'
import { ListRow, ListRowGroup } from '@/design-system/data/list-row'
import { MaskedValue } from '@/design-system/data/masked-value'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { Stat } from '@/design-system/data/stat'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { NativeSelect } from '@/design-system/forms/native-select'
import { DestinationIcon } from '@/design-system/navigation/destination-icon'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import { DeltaPill } from '@/design-system/primitives/delta-pill'
import { IconTile } from '@/design-system/primitives/icon-tile'

/** Interactive specimens for Console data, layout and navigation modules. */
export function DataLayoutSpecimens() {
  const [segment, setSegment] = useState('list')
  const [statusFilter, setStatusFilter] = useState('active')

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="text-small text-fg-muted">
          Resource toolbar and single Filter control
        </span>
        <div className="border-line bg-frame rounded-card border p-4">
          <ResourceToolbar
            variant="card"
            title="Issues"
            controls={
              <ListFilterMenu
                label="Filter"
                activeCount={statusFilter !== 'all' ? 1 : 0}
                onClear={
                  statusFilter !== 'all'
                    ? () => setStatusFilter('all')
                    : undefined
                }
              >
                <FilterField label="State">
                  <NativeSelect
                    aria-label="Specimen state"
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    className="w-full"
                  >
                    <option value="all">All</option>
                    <option value="active">Active</option>
                    <option value="done">Done</option>
                  </NativeSelect>
                </FilterField>
              </ListFilterMenu>
            }
            primaryLabel="New issue"
            onPrimaryAction={() => {}}
            filters={
              statusFilter !== 'all' ? (
                <ActiveFilterChips
                  chips={[
                    {
                      id: 'status',
                      field: 'State',
                      value: statusFilter === 'active' ? 'Active' : 'Done',
                      onRemove: () => setStatusFilter('all'),
                    },
                  ]}
                  onClearAll={() => setStatusFilter('all')}
                />
              ) : undefined
            }
          />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Identifier</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="text-fg-muted font-mono">
                  PROJ-242
                </TableCell>
                <TableCell className="text-fg font-medium">
                  Adopt Console data, layout and navigation modules
                </TableCell>
                <TableCell>
                  <Badge tone="info">In progress</Badge>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-fg-muted font-mono">
                  PROJ-241
                </TableCell>
                <TableCell className="text-fg font-medium">
                  Migrate form and overlay surfaces
                </TableCell>
                <TableCell>
                  <Badge tone="positive">Done</Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <Stat
          label="Open issues"
          value="42"
          delta={<DeltaPill direction="down">4 this week</DeltaPill>}
        />
        <Stat label="Active runs" value="6" hint="2 awaiting review" />
        <div className="flex flex-col gap-2">
          <span className="text-small text-fg-muted">Hatch bar</span>
          <HatchBar value={68} target={80} label="Milestone completion" />
          <HatchBar
            value={45}
            tone="estimate"
            label="Projected velocity estimate"
          />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-small text-fg-muted">Fact list & Masked</span>
          <FactList>
            <FactRow label="Project key" value="PROJ" mono />
            <FactRow label="Owner" value="Alex Morgan" />
            <FactRow
              label="Webhook secret"
              value={
                <MaskedValue
                  masked="whsec_••••4829"
                  label="Webhook secret"
                  reveal={async () => 'whsec_specimen_4829'}
                />
              }
            />
          </FactList>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-small text-fg-muted">
            Segmented control & Accordion
          </span>
          <SegmentedControl
            ariaLabel="Specimen layout"
            value={segment}
            onValueChange={setSegment}
            options={[
              { value: 'list', label: 'List' },
              { value: 'board', label: 'Board' },
              { value: 'timeline', label: 'Timeline' },
            ]}
          />
          <Accordion>
            <AccordionItem value="one">
              <AccordionTrigger>Layout ownership</AccordionTrigger>
              <AccordionContent>
                Console layout modules own page spacing, headers, and shells.
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="two">
              <AccordionTrigger>Single filter control</AccordionTrigger>
              <AccordionContent>
                List pages expose one Filter menu with removable chips under the
                toolbar.
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <DetailCard aria-label="Specimen detail card">
          <DetailCardHeader
            icon={
              <DestinationIcon tone="teal">
                <Folder />
              </DestinationIcon>
            }
            title="Console Design System"
            meta={<Badge tone="positive">On track</Badge>}
            subtitle="PROJ · Updated today"
          />
          <DetailCardBody className="flex flex-col gap-4">
            <DetailCardHeadline value="78%" caption="39 of 50 tasks done" />
            <DetailCardSection title="Summary">
              <DetailCardFacts>
                <DetailCardFact label="Lead" value="Sam Patel" />
                <DetailCardFact label="Identifier" value="prj_console" mono />
              </DetailCardFacts>
            </DetailCardSection>
          </DetailCardBody>
          <DetailCardIdBar>prj_01console</DetailCardIdBar>
        </DetailCard>

        <div className="flex flex-col gap-4">
          <ListRowGroup>
            <ListRow
              leading={
                <IconTile tone="info">
                  <ClipboardList />
                </IconTile>
              }
              title="Phase 3 verification"
              subtitle="Typecheck, tests and 28 theme screenshots"
              trailing={<Badge tone="info">Active</Badge>}
            />
            <ListRow
              leading={
                <DestinationIcon tone="blue">
                  <Folder />
                </DestinationIcon>
              }
              title="Projects navigation"
              subtitle="AppShell sidebar and mobile dock"
              meta="8 routes"
            />
          </ListRowGroup>

          <InsightCard
            chip="Delivery insight"
            title="Cycle time down 18% this sprint"
            action={<Button variant="secondary">Inspect runs</Button>}
          >
            Median time from brief import to merged pull request dropped from
            4.2h to 3.4h across active runs.
          </InsightCard>
        </div>
      </div>
    </div>
  )
}
