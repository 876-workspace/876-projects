'use client'

import type { AutomationRule } from '@/features/automation/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { automationRulesClient } from '@/lib/client'
import { uiRuleToServiceInput } from '@/lib/automation-mappers'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsAutomationRuleEditor } from './automation-rule-editor.js'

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

    setPending(true)
    setError(null)
    setSaved(false)
    const input = uiRuleToServiceInput(rule, {
      projectId: projectId.trim() === '' ? null : projectId.trim(),
    })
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
      router.push('/settings/automation')
      router.refresh()
      return
    }
    setSaved(true)
    setWebhookSecret('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice
          title={mode === 'create' ? 'Rule not created' : 'Rule not updated'}
          description={error.message}
        />
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Rule saved.
        </p>
      ) : null}
      <ProjectsCard>
        <ProjectsSectionHeading title="Scope" />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <ProjectsFieldLabel htmlFor="automation-rule-project">
              Project ID (optional)
            </ProjectsFieldLabel>
            <ProjectsInput
              id="automation-rule-project"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              placeholder="Leave empty for the whole workspace"
            />
          </div>
          <div>
            <ProjectsFieldLabel htmlFor="automation-rule-secret">
              Webhook secret
            </ProjectsFieldLabel>
            <ProjectsInput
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
      </ProjectsCard>
      <ProjectsAutomationRuleEditor initial={initial} />
      <div className="flex items-center gap-2">
        <ProjectsButton type="submit" disabled={pending}>
          {pending
            ? 'Saving…'
            : mode === 'create'
              ? 'Create rule'
              : 'Save rule'}
        </ProjectsButton>
        <ProjectsButton variant="secondary" href="/settings/automation">
          Cancel
        </ProjectsButton>
      </div>
    </form>
  )
}
