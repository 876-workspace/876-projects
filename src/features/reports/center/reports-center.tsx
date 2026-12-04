'use client'

import Link from 'next/link'
import { useState } from 'react'

import { Card, CardContent } from '@/design-system/data/card'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Input } from '@/design-system/forms/input'
import {
  isReportPinned,
  isSavedReportPinned,
  type ReportViews,
  type SavedReportEntry,
} from '../saved/model'
import { PinToggle, type PinTarget } from '../saved/pin-toggle'
import { CENTER_CATEGORIES, type CenterReport } from './catalog'

type Item = {
  id: string
  name: string
  description: string
  href: string
  /** Absent for pages no report definition renders. */
  pin?: { target: PinTarget; pinned: boolean }
}

function ReportList({ items }: { items: Item[] }) {
  return (
    <ul className="grid gap-x-8 md:grid-cols-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="border-divider flex items-center gap-2 border-b"
        >
          <Link
            href={item.href}
            className="focus-visible:outline-info hover:bg-hover flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-sm px-1 py-2 focus-visible:outline-2"
          >
            <span className="text-fg text-body font-medium">{item.name}</span>
            <span className="text-fg-muted text-small">{item.description}</span>
          </Link>
          {item.pin ? <PinToggle {...item.pin} name={item.name} /> : null}
        </li>
      ))}
    </ul>
  )
}

function Group({ label, items }: { label: string; items: Item[] }) {
  if (items.length === 0) return null
  return (
    <section aria-label={label}>
      <Card>
        <CardContent>
          <h2 className="text-fg text-heading mb-2">{label}</h2>
          <ReportList items={items} />
        </CardContent>
      </Card>
    </section>
  )
}

export function ReportsCenter({
  reports,
  pinnableKeys = [],
  views = { saved: [], pinned: [] },
}: {
  reports: CenterReport[]
  /** Reports the viewer can run, which are also the ones that can be pinned. */
  pinnableKeys?: readonly string[]
  views?: ReportViews
}) {
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const matches = (...texts: string[]) =>
    !needle || texts.join(' ').toLowerCase().includes(needle)

  const builtIn = (report: CenterReport): Item => ({
    id: report.key,
    name: report.name,
    description: report.description,
    href: report.href,
    pin: pinnableKeys.includes(report.key)
      ? {
          target: { type: 'report', key: report.key },
          pinned: isReportPinned(views, report.key),
        }
      : undefined,
  })
  const savedItem = (entry: SavedReportEntry): Item => {
    const base = reports.find((report) => report.key === entry.key)
    return {
      id: entry.id,
      name: entry.name,
      description: [
        base?.name,
        entry.visibility === 'shared' ? 'Shared' : 'Personal',
        entry.description,
      ]
        .filter(Boolean)
        .join(' · '),
      href: entry.href,
      pin: {
        target: { type: 'saved', id: entry.id },
        pinned: isSavedReportPinned(views, entry.id),
      },
    }
  }
  const found = (item: Item) => matches(item.name, item.description)

  // A saved report or pin is shown only while its report can be run.
  const pinned = views.pinned.flatMap((pin) => {
    const key = pin.type === 'report' ? pin.key : pin.report.key
    const report = reports.find((entry) => entry.key === key)
    if (!report || !pinnableKeys.includes(key)) return []
    return [pin.type === 'report' ? builtIn(report) : savedItem(pin.report)]
  })
  const saved = views.saved
    .filter((entry) => pinnableKeys.includes(entry.key))
    .map(savedItem)

  const matching = reports.filter((report) =>
    matches(
      report.name,
      report.description,
      CENTER_CATEGORIES.find((c) => c.key === report.category)?.label ?? ''
    )
  )
  const shownPinned = pinned.filter(found)
  const shownSaved = saved.filter(found)

  return (
    <div className="flex flex-col gap-5">
      <Input
        type="search"
        aria-label="Search reports"
        placeholder="Search reports"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="max-w-md"
      />
      <Group label="Pinned" items={shownPinned} />
      <Group label="Saved" items={shownSaved} />
      {CENTER_CATEGORIES.map((category) => (
        <Group
          key={category.key}
          label={category.label}
          items={matching
            .filter((r) => r.category === category.key)
            .map(builtIn)}
        />
      ))}
      {matching.length + shownPinned.length + shownSaved.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              {needle
                ? `No reports match “${search.trim()}”`
                : 'No reports are available to you'}
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}
    </div>
  )
}
