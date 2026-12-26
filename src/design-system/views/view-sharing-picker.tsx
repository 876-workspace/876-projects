'use client'

import type { ListViewVisibility } from '@876/projects/list-views'

import { ChevronDownIcon } from '@/components/ui/icons'
import { RadioGroup, RadioGroupItem } from '@/design-system/forms/radio-group'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'

const LABELS: Record<ListViewVisibility, string> = {
  private: 'Only me',
  organization: 'Everyone',
}

/**
 * Who can see a view, chosen beside Save while the list header is being
 * edited. The API still checks who may share.
 */
export function ViewSharingPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ListViewVisibility
  onChange: (value: ListViewVisibility) => void
  disabled?: boolean
}) {
  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        aria-label={`Who can see this view: ${LABELS[value]}`}
        className="text-small text-fg-muted hover:text-fg rounded-control inline-flex min-h-8 items-center gap-1 px-2 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) max-md:min-h-11"
      >
        {LABELS[value]}
        <ChevronDownIcon aria-hidden="true" className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-3 p-3">
        <p className="text-body font-medium">Who can see this view</p>
        <RadioGroup
          aria-label="Who can see this view"
          value={value}
          onValueChange={(next) => onChange(next as ListViewVisibility)}
          className="gap-2"
        >
          {(['private', 'organization'] as const).map((visibility) => (
            <label
              key={visibility}
              className="text-body flex min-h-8 cursor-pointer items-center gap-2 max-md:min-h-11"
            >
              <RadioGroupItem value={visibility} />
              <span>{LABELS[visibility]}</span>
            </label>
          ))}
        </RadioGroup>
      </PopoverContent>
    </Popover>
  )
}
