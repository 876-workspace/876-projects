'use client'

import { useState } from 'react'

import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import { Label } from '@/design-system/forms/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/design-system/forms/select'

/** Interactive form controls for the `/design` gallery. */
export function FormSpecimens() {
  const [search, setSearch] = useState('')
  const [priority, setPriority] = useState('medium')

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <Label>Inline search</Label>
        <InlineSearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search issues…"
        />
      </div>
      <div>
        <Label>Custom select</Label>
        <Select
          value={priority}
          onValueChange={(next) => {
            if (next) setPriority(next)
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="urgent">Urgent</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="low">Low</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
