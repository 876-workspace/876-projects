'use client'

import type { AutomationRule } from '@/features/automation/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { automationRulesClient } from '@/lib/client'
import { uiRuleToServiceInput } from '@/lib/automation-mappers'

import { ProjectsAutomationRuleEditor } from './automation-rule-editor.js'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Props = {
  mode: 'create' | 'edit'
  ruleId?: string
  initial: AutomationRule
}

function readRule(form: HTMLFormElement): AutomationRule | null {
  const raw = new FormData(form).get('rule')
  try {
    const parsed: unknown = JSON.parse(String(raw ?? 'null'))
    if (parsed && typeof parsed === 'object' && 'actions' in parsed)
      return parsed as AutomationRule
    return null
  } catch {
    return null
  }
}

export function AutomationRuleForm({ mode, ruleId, initial }: Props) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [projectId, setProjectId] = useState(initial.projectId ?? '')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [saved, setSaved] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const rule = readRule(event.currentTarget)
    if (!rule || rule.name.trim() === '') {
      setError({
        code: 'projects/invalid-automation-rule',
        message: 'Give the rule a name, at least one trigger, and one action.',
      })
      return
    }

    setError(null)
    setSaved(false)
    let input: ReturnType<typeof uiRuleToServiceInput>
    try {
      input = uiRuleToServiceInput(rule, {
        projectId: projectId.trim() === '' ? null : projectId.trim(),
      })
    } catch (error) {
      setError({
        code: 'projects/invalid-automation-action',
        message:
          error instanceof Error
            ? error.message
            : 'Check the rule action values.',
      })
      return
    }
    setPending(true)
    const payload = webhookSecret === '' ? input : { ...input, webhookSecret }
    const result =
      mode === 'create'
        ? await automationRulesClient.create(payload)
        : await automationRulesClient.update(ruleId ?? initial.id, payload)
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/automation-save-failed',
        message: result.error?.message ?? 'The rule could not be saved.',
      })
      return
    }
    if (mode === 'create') {
      unsaved.markClean()
      router.push('/settings/automation')
      router.refresh()
      return
    }
    setSaved(true)
    setWebhookSecret('')
    unsaved.markClean()
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label={mode === 'create' ? 'Rule not created' : 'Rule not updated'}
        >
          {error.message}
        </Callout>
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Rule saved.
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Scope
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="automation-rule-project">
                Project ID (optional)
              </Label>
              <Input
                id="automation-rule-project"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                placeholder="Leave empty for the whole workspace"
              />
            </div>
            <div>
              <Label htmlFor="automation-rule-secret">Webhook secret</Label>
              <Input
                id="automation-rule-secret"
                name="webhookSecret"
                type="password"
                value={webhookSecret}
                onChange={(event) => setWebhookSecret(event.target.value)}
                placeholder={
                  initial.hasWebhookSecret
                    ? 'Set — leave blank to keep it'
                    : 'Only needed for call-webhook actions'
                }
                autoComplete="new-password"
              />
            </div>
          </div>
        </CardContent>
      </Card>
      <ProjectsAutomationRuleEditor initial={initial} />
      <div className="flex items-center gap-2">
        <Button type="submit" loading={pending}>
          {mode === 'create' ? 'Create rule' : 'Save rule'}
        </Button>
        <Link
          href={'/settings/automation'}
          className={buttonVariants({ variant: 'secondary' })}
        >
          Cancel
        </Link>
      </div>
    </form>
  )
}
