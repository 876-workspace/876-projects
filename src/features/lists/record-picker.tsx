'use client'

import { useState } from 'react'
import type { ViewRecordKind } from '@876/projects/views'

import { ChevronDownIcon, XIcon } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { RecordSearch } from '@/design-system/views/record-search'
import { recordMark } from '@/design-system/primitives/record-mark'

import type { RelationOptionsPage } from '@/components/ui/views/use-resource-view'

import { useListContext } from './list-context'

export type PickedRecord = { value: string; label: string }
export type SearchRecords = (search: {
  q?: string
  cursor?: string
}) => Promise<RelationOptionsPage | null>

/**
 * One record, searched on the server like a view's filter, for a form over
 * the list. A form reads its ID as `name`.
 */
export function RecordPicker({
  id,
  name,
  label,
  record,
  defaultValue = null,
}: {
  id?: string
  name: string
  /** What is picked, such as "Project". */
  label: string
  /** A kind that views can search, or a search of its own. */
  record: ViewRecordKind | SearchRecords
  defaultValue?: PickedRecord | null
}) {
  const { api } = useListContext()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState(defaultValue)
  const pick = (next: PickedRecord | null) => {
    setPicked(next)
    setOpen(false)
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      <input type="hidden" name={name} value={picked?.value ?? ''} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              className="min-w-0 flex-1 justify-between font-normal"
              aria-label={`${label}: ${picked?.label ?? 'none'}`}
            />
          }
        >
          <span className={`truncate ${picked ? '' : 'text-fg-muted'}`}>
            {picked?.label ?? 'Choose…'}
          </span>
          <ChevronDownIcon aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 gap-0 p-0">
          <RecordSearch
            label={label}
            load={
              typeof record === 'function'
                ? record
                : async (search) =>
                    (await api.options({ record, ...search })).data
            }
            isChosen={(value) => value === picked?.value}
            onChoose={pick}
            mark={(option) =>
              typeof record === 'function'
                ? null
                : recordMark(record, option.label)
            }
          />
        </PopoverContent>
      </Popover>
      {picked ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => pick(null)}
        >
          <XIcon aria-hidden="true" />
        </Button>
      ) : null}
    </span>
  )
}
