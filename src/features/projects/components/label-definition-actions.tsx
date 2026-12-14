'use client'

import type { Label } from '@876/projects/contracts'
import { labelsClient } from '@/lib/client'
import { OrganizationDefinitionEditor } from './organization-definition-editor'

export function LabelDefinitionActions({ label }: { label: Label }) {
  return (
    <OrganizationDefinitionEditor
      record={label.isGroup ? 'label group' : 'label'}
      initial={{
        name: label.name,
        description: label.description,
        position: label.position ?? 0,
        color: label.color,
      }}
      maxName={60}
      archived={label.archivedAt != null}
      onSave={(patch) => labelsClient.update(label.id, patch)}
      onArchive={() =>
        labelsClient.update(label.id, { archived: label.archivedAt == null })
      }
    />
  )
}
