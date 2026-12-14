'use client'

import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'

export function SettingsSearch({
  query,
  onChange,
  resultCount,
  className,
}: {
  query: string
  onChange: (query: string) => void
  resultCount: number
  className?: string
}) {
  return (
    <div role="search" aria-label="Settings directory" className={className}>
      <div className="flex items-center gap-2">
        <Input
          type="search"
          aria-label="Search settings"
          placeholder="Search settings"
          value={query}
          onChange={(event) => onChange(event.target.value)}
        />
        {query ? (
          <Button type="button" variant="ghost" onClick={() => onChange('')}>Clear</Button>
        ) : null}
      </div>
      <div className="sr-only" role="status">
        {query.trim() ? `${resultCount} setting${resultCount === 1 ? '' : 's'} found` : ''}
      </div>
    </div>
  )
}
