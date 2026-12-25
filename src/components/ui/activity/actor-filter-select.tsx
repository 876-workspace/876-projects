'use client'

import { useState } from 'react'

import { SearchableSelect } from '../components/searchable-select'
import type { ActivityFilterOption } from './types'

/**
 * The person filter of the activity form: each person with their avatar. It
 * submits through a hidden input, so the surrounding GET form stays a plain
 * form.
 */
export function ActorFilterSelect({
  actors,
  defaultValue,
}: {
  actors: readonly ActivityFilterOption[]
  defaultValue: string
}) {
  const [value, setValue] = useState(defaultValue)
  return (
    <>
      <input type="hidden" name="actor" value={value} />
      <SearchableSelect
        ariaLabel="Person"
        value={value}
        onValueChange={setValue}
        placeholder="Everyone"
        searchPlaceholder="Search people…"
        className="h-8 min-w-40"
        options={[
          { value: '', label: 'Everyone' },
          ...actors.map((actor) => ({
            value: actor.value,
            label: actor.label,
          })),
        ]}
      />
    </>
  )
}
