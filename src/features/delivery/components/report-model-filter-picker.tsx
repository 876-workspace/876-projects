'use client'

import * as React from 'react'
import { ModelPicker, type ModelPickerValue } from '@/ai/catalog/model-picker'

export function ReportModelFilterPicker({
  initialValue,
}: {
  initialValue: string
}) {
  const [value, setValue] = React.useState<ModelPickerValue | null>(() =>
    initialValue.trim() ? { modelKey: initialValue.trim() } : null
  )

  return (
    <ModelPicker
      name="modelKey"
      value={value}
      onChange={setValue}
      placeholder="Any model"
    />
  )
}
