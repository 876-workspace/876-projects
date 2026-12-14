'use client'

import { labelsClient } from '@/lib/client'

import { CreateResourceForm } from './create-resource-form.js'

export function NewLabelForm({
  isGroup = false,
  returnTo = '/labels',
}: { isGroup?: boolean; returnTo?: '/labels' | '/settings/labels' }) {
  return (
    <CreateResourceForm
      nameLabel="Name"
      namePlaceholder="bug"
      submit={({ name, description }) =>
        labelsClient.create({ name, description, ...(isGroup ? { isGroup: true } : {}) })
      }
      redirectTo={() => returnTo}
    />
  )
}
