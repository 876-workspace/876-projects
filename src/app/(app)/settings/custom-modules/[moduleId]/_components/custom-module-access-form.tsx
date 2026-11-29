'use client'

import type { CustomModule } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModulesClient } from '@/lib/client'

export function CustomModuleAccessForm({ module }: { module: CustomModule }) {
  const router = useRouter()
  const [singularName, setSingularName] = useState(module.singularName)
  const [pluralName, setPluralName] = useState(module.pluralName)
  const [icon, setIcon] = useState(module.icon ?? '')
  const [roleKeys, setRoleKeys] = useState(
    module.restrictedToRoleKeys.join('\n')
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [saved, setSaved] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    setPending(true)
    setError(null)
    setSaved(false)
    const restrictedToRoleKeys = roleKeys
      .split('\n')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '')
    const result = await customModulesClient.update(module.id, {
      ...(singularName.trim() !== module.singularName
        ? { singularName: singularName.trim() }
        : {}),
      ...(pluralName.trim() !== module.pluralName
        ? { pluralName: pluralName.trim() }
        : {}),
      ...(icon.trim() !== (module.icon ?? '')
        ? { icon: icon.trim() === '' ? null : icon.trim() }
        : {}),
      restrictedToRoleKeys,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/custom-module-save-failed',
          message: 'The module could not be updated.',
        }
      )
      return
    }
    setSaved(true)
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-5">
      {error ? (
        <ProjectsNotice
          title="Module not updated"
          description={error.message}
        />
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Module updated.
        </p>
      ) : null}
      <ProjectsCard>
        <ProjectsSectionHeading title="Module" />
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectsFormRow
            label="Singular name"
            htmlFor="module-access-singular"
          >
            <ProjectsInput
              id="module-access-singular"
              value={singularName}
              onChange={(event) => setSingularName(event.target.value)}
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Plural name" htmlFor="module-access-plural">
            <ProjectsInput
              id="module-access-plural"
              value={pluralName}
              onChange={(event) => setPluralName(event.target.value)}
            />
          </ProjectsFormRow>
        </div>
        <ProjectsFormRow label="Icon key" htmlFor="module-access-icon">
          <ProjectsInput
            id="module-access-icon"
            value={icon}
            onChange={(event) => setIcon(event.target.value)}
            placeholder="forms"
          />
        </ProjectsFormRow>
        <ProjectsFormRow
          label="Restricted role keys"
          htmlFor="module-access-roles"
          hint="One per line. Empty means every viewer may use the module."
        >
          <ProjectsTextarea
            id="module-access-roles"
            value={roleKeys}
            onChange={(event) => setRoleKeys(event.target.value)}
            rows={4}
            placeholder={'admin\nmanager'}
          />
        </ProjectsFormRow>
        <div>
          <ProjectsButton type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save module'}
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
