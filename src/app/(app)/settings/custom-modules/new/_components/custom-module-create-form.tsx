'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModulesClient } from '@/lib/client'
import { keyFromName } from '@/lib/custom-modules/module-access'

const ICON_OPTIONS = [
  'forms',
  'projects',
  'issues',
  'labels',
  'members',
  'reports',
  'settings',
]

export function CustomModuleCreateForm() {
  const router = useRouter()
  const [singularName, setSingularName] = useState('')
  const [pluralName, setPluralName] = useState('')
  const [key, setKey] = useState('')
  const [scope, setScope] = useState<'org' | 'project'>('org')
  const [icon, setIcon] = useState('forms')
  const [roleKeys, setRoleKeys] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const resolvedKey = keyFromName(key || pluralName)
    if (!singularName.trim() || !pluralName.trim() || !resolvedKey) {
      setError({
        code: 'projects/custom-module-invalid',
        message: 'Give the module singular and plural names.',
      })
      return
    }

    setPending(true)
    setError(null)
    const restrictedToRoleKeys = roleKeys
      .split('\n')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '')
    const result = await customModulesClient.create({
      scope,
      key: resolvedKey,
      singularName: singularName.trim(),
      pluralName: pluralName.trim(),
      icon,
      ...(restrictedToRoleKeys.length > 0 ? { restrictedToRoleKeys } : {}),
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/custom-module-save-failed',
          message: 'The custom module could not be created.',
        }
      )
      return
    }

    router.push(
      `/settings/custom-modules/${encodeURIComponent(result.data.id)}`
    )
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-5">
      {error ? (
        <ProjectsNotice
          title="Module not created"
          description={error.message}
        />
      ) : null}
      <ProjectsCard>
        <ProjectsSectionHeading title="Module" />
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectsFormRow
            label="Singular name"
            htmlFor="module-singular"
            required
          >
            <ProjectsInput
              id="module-singular"
              value={singularName}
              onChange={(event) => setSingularName(event.target.value)}
              placeholder="Risk"
              autoFocus
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Plural name" htmlFor="module-plural" required>
            <ProjectsInput
              id="module-plural"
              value={pluralName}
              onChange={(event) => setPluralName(event.target.value)}
              placeholder="Risks"
            />
          </ProjectsFormRow>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectsFormRow
            label="Key"
            htmlFor="module-key"
            hint="Kebab-case, used in URLs and layouts."
          >
            <ProjectsInput
              id="module-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={keyFromName(pluralName) || 'risks'}
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Scope" htmlFor="module-scope">
            <ProjectsNativeSelect
              id="module-scope"
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as 'org' | 'project')
              }
            >
              <option value="org">Organization</option>
              <option value="project">Project</option>
            </ProjectsNativeSelect>
          </ProjectsFormRow>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectsFormRow label="Icon" htmlFor="module-icon">
            <ProjectsNativeSelect
              id="module-icon"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
            >
              {ICON_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </ProjectsNativeSelect>
          </ProjectsFormRow>
          <ProjectsFormRow
            label="Restricted role keys"
            htmlFor="module-roles"
            hint="One per line. Empty means every viewer may use the module."
          >
            <ProjectsTextarea
              id="module-roles"
              value={roleKeys}
              onChange={(event) => setRoleKeys(event.target.value)}
              placeholder={'admin\nmanager'}
              rows={3}
            />
          </ProjectsFormRow>
        </div>
        <div>
          <ProjectsButton type="submit" disabled={pending}>
            {pending ? 'Creating…' : 'Create module'}
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
