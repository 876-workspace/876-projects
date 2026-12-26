'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModulesClient } from '@/lib/client'
import { keyFromName } from '@/lib/custom-modules/module-access'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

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
  const unsaved = useUnsavedChanges()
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

    unsaved.markClean()
    router.push(
      `/settings/custom-modules/${encodeURIComponent(result.data.id)}`
    )
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-2xl flex-col gap-5"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Module not created">
          {error.message}
        </Callout>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Module
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormRow label="Singular name" htmlFor="module-singular" required>
              <Input
                id="module-singular"
                value={singularName}
                onChange={(event) => setSingularName(event.target.value)}
                placeholder="Risk"
                autoFocus
              />
            </FormRow>
            <FormRow label="Plural name" htmlFor="module-plural" required>
              <Input
                id="module-plural"
                value={pluralName}
                onChange={(event) => setPluralName(event.target.value)}
                placeholder="Risks"
              />
            </FormRow>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormRow
              label="Key"
              htmlFor="module-key"
              hint="Kebab-case, used in URLs and layouts."
            >
              <Input
                id="module-key"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder={keyFromName(pluralName) || 'risks'}
              />
            </FormRow>
            <FormRow label="Scope" htmlFor="module-scope">
              <NativeSelect
                id="module-scope"
                value={scope}
                onChange={(event) =>
                  setScope(event.target.value as 'org' | 'project')
                }
              >
                <option value="org">Organization</option>
                <option value="project">Project</option>
              </NativeSelect>
            </FormRow>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormRow label="Icon" htmlFor="module-icon">
              <NativeSelect
                id="module-icon"
                value={icon}
                onChange={(event) => setIcon(event.target.value)}
              >
                {ICON_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </NativeSelect>
            </FormRow>
            <FormRow
              label="Restricted role keys"
              htmlFor="module-roles"
              hint="One per line. Empty means every viewer may use the module."
            >
              <Textarea
                id="module-roles"
                value={roleKeys}
                onChange={(event) => setRoleKeys(event.target.value)}
                placeholder={'admin\nmanager'}
                rows={3}
              />
            </FormRow>
          </div>
          <div>
            <Button type="submit" loading={pending}>
              Create module
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
