'use client'

import type { CustomModule } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModulesClient } from '@/lib/client'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function CustomModuleAccessForm({ module }: { module: CustomModule }) {
  const unsaved = useUnsavedChanges()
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
    unsaved.markClean()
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
        <Callout tone="negative" role="alert" label="Module not updated">
          {error.message}
        </Callout>
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Module updated.
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Module
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormRow label="Singular name" htmlFor="module-access-singular">
              <Input
                id="module-access-singular"
                value={singularName}
                onChange={(event) => setSingularName(event.target.value)}
              />
            </FormRow>
            <FormRow label="Plural name" htmlFor="module-access-plural">
              <Input
                id="module-access-plural"
                value={pluralName}
                onChange={(event) => setPluralName(event.target.value)}
              />
            </FormRow>
          </div>
          <FormRow label="Icon key" htmlFor="module-access-icon">
            <Input
              id="module-access-icon"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
              placeholder="forms"
            />
          </FormRow>
          <FormRow
            label="Restricted role keys"
            htmlFor="module-access-roles"
            hint="One per line. Empty means every viewer may use the module."
          >
            <Textarea
              id="module-access-roles"
              value={roleKeys}
              onChange={(event) => setRoleKeys(event.target.value)}
              rows={4}
              placeholder={'admin\nmanager'}
            />
          </FormRow>
          <div>
            <Button type="submit" loading={pending}>
              Save module
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
