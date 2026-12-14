'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/design-system/primitives/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/design-system/data/card'
import { filterSettingsDirectory } from '../_lib/filter-settings-directory'
import type { SettingsNavGroup } from '../_lib/settings-nav'
import { SettingsSearch } from './settings-search'

export function SettingsDirectory({ groups }: { groups: SettingsNavGroup[] }) {
  const [query, setQuery] = useState('')
  const matching = filterSettingsDirectory(groups, query)
  return (
    <>
      <SettingsSearch query={query} onChange={setQuery}
        resultCount={matching.reduce((count, group) => count + group.items.length, 0)} />
      {matching.length === 0 && query.trim() ? (
        <p className="text-fg-muted">No settings match your search.</p>
      ) : null}
      {matching.map((group) => (
        <Card key={group.label}>
          <CardHeader>
            <CardTitle
              role="heading"
              aria-level={2}
              id={`settings-${group.label}`}
            >
              {group.label}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-line divide-y">
              {group.items.map((item) =>
                item.availability === 'available' && item.href ? (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="focus-visible:outline-info group flex items-center justify-between gap-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <span className="text-fg text-small font-medium group-hover:underline">
                        {item.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-fg-muted text-small"
                      >
                        →
                      </span>
                    </Link>
                  </li>
                ) : (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="text-fg-muted text-small">
                      {item.label}
                    </span>
                    <Badge variant="dot" tone="neutral">
                      Planned
                    </Badge>
                  </li>
                )
              )}
            </ul>
          </CardContent>
        </Card>
      ))}
    </>
  )
}
