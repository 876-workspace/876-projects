'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  EXTERNAL_WORKER_LABELS,
  externalWorkerHarnessSchema,
  type OutsidePullRequest,
} from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Badge } from '@/design-system/primitives/badge'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { FormDialog, formResult, formText } from '@/features/lists/form-dialog'
import { workHandoffsClient } from '@/lib/client'
import { handoffAgo, outsidePullRequestStatus } from './handoff-status'

const linkClass =
  'text-info focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'

/** A pull request from an agent 876 cannot see, with what it needs. */
export function OutsidePullRequestRow({
  pullRequest,
  now,
  canIdentify,
  onChanged,
}: {
  pullRequest: OutsidePullRequest
  now: number
  canIdentify: boolean
  onChanged: (pullRequest: OutsidePullRequest) => void
}) {
  const [identifying, setIdentifying] = useState(false)
  const status = outsidePullRequestStatus(pullRequest)
  const { harness } = resolveAiIdentity({ harness: pullRequest.agent })
  return (
    <li className="py-2">
      <article
        aria-label={`${pullRequest.agentName} · ${pullRequest.title}`}
        data-testid="outside-pull-request"
        className="bg-card border-line rounded-card min-w-0 border p-4"
      >
        <header className="flex min-w-0 items-start gap-2">
          <HarnessMark
            iconKey={harness.iconKey}
            name={pullRequest.agentName}
            size={16}
            className="mt-0.5"
          />
          <h3 className="text-fg text-body min-w-0 flex-1 font-semibold break-words">
            <a
              href={pullRequest.url}
              target="_blank"
              rel="noreferrer"
              className="focus-visible:outline-info line-clamp-2 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {pullRequest.agentName} · {pullRequest.title}
            </a>
          </h3>
          {canIdentify ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`Actions for ${pullRequest.title}`}
                className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-filled rounded-control -my-2.5 -mr-2.5 flex size-11 shrink-0 items-center justify-center focus-visible:outline-2"
              >
                <MoreHorizontalIcon aria-hidden className="size-5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => setIdentifying(true)}>
                  Identify agent
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </header>
        <div className="text-fg-muted text-caption mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {status ? (
            <Badge
              variant={status.tone === 'neutral' ? 'dot' : 'pill'}
              tone={status.tone}
            >
              {status.text}
            </Badge>
          ) : null}
          {pullRequest.issueKeys.map((issueKey) => (
            <Link
              key={issueKey}
              href={`/issues/${encodeURIComponent(issueKey)}`}
              className={linkClass}
            >
              {issueKey}
            </Link>
          ))}
          <time
            suppressHydrationWarning
            dateTime={new Date(pullRequest.lastActivityAt * 1000).toISOString()}
          >
            {handoffAgo(pullRequest.lastActivityAt, now)}
          </time>
        </div>
      </article>
      {identifying ? (
        <IdentifyDialog
          pullRequest={pullRequest}
          onClose={() => setIdentifying(false)}
          onChanged={onChanged}
        />
      ) : null}
    </li>
  )
}

function IdentifyDialog({
  pullRequest,
  onClose,
  onChanged,
}: {
  pullRequest: OutsidePullRequest
  onClose: () => void
  onChanged: (pullRequest: OutsidePullRequest) => void
}) {
  return (
    <FormDialog
      title="Identify pull request"
      description={`Who opened pull request #${pullRequest.number}, and for which Issue.`}
      submitLabel="Save"
      onClose={onClose}
      onSubmit={async (form) => {
        const model = formText(form, 'model')
        const issue = formText(form, 'issue')
        const result = await workHandoffsClient.identifyOutside({
          pullRequestUrl: pullRequest.url,
          agent: externalWorkerHarnessSchema.parse(form.get('agent')),
          ...(model ? { model } : {}),
          ...(issue ? { issue } : {}),
        })
        if (!result.error) onChanged(result.data)
        return formResult(result)
      }}
    >
      <div>
        <Label htmlFor="outside-agent">Agent</Label>
        <NativeSelect
          id="outside-agent"
          name="agent"
          defaultValue={pullRequest.agent}
          className="w-full"
        >
          {externalWorkerHarnessSchema.options.map((agent) => (
            <option key={agent} value={agent}>
              {EXTERNAL_WORKER_LABELS[agent]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div>
        <Label htmlFor="outside-model">Model (optional)</Label>
        <Input
          id="outside-model"
          name="model"
          maxLength={120}
          defaultValue={
            pullRequest.agentSource === 'set' ? (pullRequest.model ?? '') : ''
          }
        />
      </div>
      <div>
        <Label htmlFor="outside-issue">Issue key (optional)</Label>
        <Input id="outside-issue" name="issue" maxLength={200} />
      </div>
    </FormDialog>
  )
}
