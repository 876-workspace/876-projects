'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { TriageListRow } from '@876/projects/contracts'

import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { formatDate } from '@/features/projects/format-date'
import { isShortcutSuppressed } from '@/features/projects/shortcuts/registry'
import { useShortcutHandler } from '@/features/projects/shortcuts/shortcuts-host'
import { request } from '@/lib/client/request'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  FormDialog,
  formResult,
  formText,
  type FormResult,
} from './form-dialog'
import { FormField } from './form-field'
import {
  choiceLabel,
  DateCell,
  PersonCell,
  RecordName,
  TeamCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'
import { RecordPicker } from './record-picker'

const RESOURCE = 'projects.triage'
const issueHref = ({ identifier }: Pick<TriageListRow, 'identifier'>) =>
  `/issues/${encodeURIComponent(identifier)}`
/** Marks each Issue's name, for the keys that move between them. */
const ROW_ATTRIBUTE = 'data-triage-issue'

const ACTIONS = {
  accept: { label: 'Accept', key: '1', done: 'accepted' },
  assign: { label: 'Accept and assign…', key: null, done: 'accepted' },
  duplicate: {
    label: 'Mark as duplicate…',
    key: '2',
    done: 'marked as a duplicate',
  },
  decline: { label: 'Decline…', key: '3', done: 'declined' },
  snooze: { label: 'Snooze…', key: 'h', done: 'snoozed' },
} as const
type Action = keyof typeof ACTIONS
const ACTION_NAMES = Object.keys(ACTIONS) as Action[]

const definitionFor = (
  /** Acts on an Issue; missing for people who may only look. */
  act?: (issue: TriageListRow, action: Action) => void
): ListDefinition<TriageListRow> => ({
  copy: {
    section: 'Triage',
    noun: 'new issues',
    empty: {
      title: 'Nothing to triage',
      description:
        'New issues from integrations, imports and people outside a team show here when the team has triage on.',
    },
    noResults: { title: 'No new issues match' },
    error: { title: 'Triage could not be loaded' },
  },
  searchPlaceholder: 'Search new issues…',
  href: issueHref,
  columns: (context) => ({
    issue: {
      cell: (issue) => (
        <span
          {...{ [ROW_ATTRIBUTE]: '' }}
          onKeyDown={(event) => {
            const action = ACTION_NAMES.find(
              (name) => ACTIONS[name].key === event.key.toLowerCase()
            )
            if (!act || !action || isShortcutSuppressed(event)) return
            event.preventDefault()
            act(issue, action)
          }}
        >
          <RecordName
            name={issue.title}
            href={issueHref(issue)}
            detail={issue.identifier}
          />
        </span>
      ),
    },
    team: { cell: ({ team }) => <TeamCell id={team.id} name={team.name} /> },
    source: {
      cell: ({ source }) => choiceLabel(RESOURCE, 'source', source),
      cellClassName: 'text-fg-muted',
    },
    priority: {
      cell: ({ priority }) => choiceLabel(RESOURCE, 'priority', priority),
    },
    arrived: {
      cell: ({ enteredAt }) => <DateCell value={enteredAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    project: {
      cell: ({ projectName }) =>
        projectName ?? <span className="text-fg-muted">—</span>,
    },
    creator: {
      cell: ({ createdBy }) => <PersonCell id={createdBy} {...context} />,
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: ({ identifier, team, source }) => [
      identifier,
      team.name,
      choiceLabel(RESOURCE, 'source', source),
    ],
    meta: ({ enteredAt }) => formatDate(enteredAt),
  }),
  groupValue: (issue, field) => {
    if (field === 'team') return issue.team.id
    if (field === 'source') return issue.source
    return field === 'priority' ? issue.priority : null
  },
  groupLabel: ({ team }, field) => (field === 'team' ? team.name : undefined),
  ...(act && {
    rowActions: (issue) =>
      ACTION_NAMES.map((action) => ({
        label: ACTIONS[action].label,
        onSelect: () => act(issue, action),
      })),
  }),
})

async function decide(
  issue: TriageListRow,
  action: Action,
  body: unknown
): Promise<FormResult> {
  const result = formResult(
    await request<unknown>(
      `/api/teams/${encodeURIComponent(issue.team.id)}/triage/${encodeURIComponent(issue.id)}/${action === 'assign' ? 'accept' : action}`,
      { method: 'POST', body: JSON.stringify(body) }
    )
  )
  if (result.ok) toast.success(`${issue.identifier} ${ACTIONS[action].done}`)
  return result
}

/** J and K step through the names; 1, 2, 3 and H act on the one in focus. */
function moveFocus(step: number) {
  const links = [
    ...document.querySelectorAll<HTMLElement>(`[${ROW_ATTRIBUTE}] a`),
  ]
  const current = links.findIndex((link) => link === document.activeElement)
  // The first press lands on the first name, whichever key it was.
  links[current < 0 ? 0 : current + step]?.focus()
}

const localTime = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16)
const tomorrow = () => localTime(new Date(Date.now() + 86_400_000))

type DialogAction = Exclude<Action, 'accept'>
const DIALOGS: Readonly<
  Record<
    DialogAction,
    {
      title: string
      submitLabel: string
      destructive?: boolean
      /** What the form asks for, or what is wrong with it. */
      body: (form: FormData) => Record<string, unknown> | string
    }
  >
> = {
  assign: {
    title: 'Accept and assign',
    submitLabel: 'Accept',
    body: (form) =>
      Object.fromEntries(
        ['assigneeUserId', 'projectId', 'cycleId'].flatMap((name) => {
          const value = formText(form, name)
          return value ? [[name, value]] : []
        })
      ),
  },
  duplicate: {
    title: 'Mark as duplicate',
    submitLabel: 'Mark as duplicate',
    body: (form) => {
      const canonicalIssueRef = formText(form, 'canonicalIssueRef')
      return canonicalIssueRef
        ? { canonicalIssueRef }
        : 'Choose the issue this duplicates.'
    },
  },
  decline: {
    title: 'Decline issue',
    submitLabel: 'Decline',
    destructive: true,
    body: (form) => {
      const reason = formText(form, 'reason')
      return reason ? { reason } : 'Enter a reason for declining this issue.'
    },
  },
  snooze: {
    title: 'Snooze issue',
    submitLabel: 'Snooze',
    body: (form) => {
      const until = Math.floor(
        new Date(formText(form, 'until') ?? '').getTime() / 1000
      )
      return until > Date.now() / 1000
        ? { until }
        : 'Choose a time in the future.'
    },
  },
}

function TriageDialog({
  issue,
  action,
  onClose,
}: {
  issue: TriageListRow
  action: DialogAction
  onClose: () => void
}) {
  const { title, submitLabel, destructive, body } = DIALOGS[action]
  return (
    <FormDialog
      title={title}
      description={`${issue.identifier} ${issue.title}`}
      submitLabel={submitLabel}
      destructive={destructive}
      onClose={onClose}
      onSubmit={async (form) => {
        const input = body(form)
        return typeof input === 'string'
          ? { ok: false, message: input }
          : decide(issue, action, input)
      }}
    >
      {action === 'assign' ? (
        <>
          <FormField label="Assignee" htmlFor="triage-assignee">
            <RecordPicker
              id="triage-assignee"
              name="assigneeUserId"
              label="Assignee"
              record="person"
            />
          </FormField>
          <FormField label="Project" htmlFor="triage-project">
            <RecordPicker
              id="triage-project"
              name="projectId"
              label="Project"
              record="project"
            />
          </FormField>
          <FormField label="Cycle" htmlFor="triage-cycle">
            <RecordPicker
              id="triage-cycle"
              name="cycleId"
              label="Cycle"
              record="cycle"
            />
          </FormField>
        </>
      ) : action === 'duplicate' ? (
        <FormField label="Duplicate of" htmlFor="triage-duplicate" required>
          <RecordPicker
            id="triage-duplicate"
            name="canonicalIssueRef"
            label="Issue"
            record="issue"
          />
        </FormField>
      ) : action === 'decline' ? (
        <FormField
          label="Reason, posted as a comment"
          htmlFor="triage-reason"
          required
        >
          <Textarea
            id="triage-reason"
            name="reason"
            rows={3}
            maxLength={10_000}
            autoFocus
          />
        </FormField>
      ) : (
        <FormField label="Until" htmlFor="triage-until" required>
          <Input
            id="triage-until"
            name="until"
            type="datetime-local"
            defaultValue={tomorrow()}
            autoFocus
          />
        </FormField>
      )}
    </FormDialog>
  )
}

/** New issues of a person's teams, to accept, decline, link or put off. */
export function TriageList({
  served,
  canEdit,
}: {
  served: ServedRows<ListPage<TriageListRow>>
  canEdit: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState<{
    issue: TriageListRow
    action: DialogAction
  } | null>(null)
  useShortcutHandler('move-down', () => moveFocus(1))
  useShortcutHandler('move-up', () => moveFocus(-1))
  const definition = useMemo(
    () =>
      canEdit
        ? definitionFor((issue, action) => {
            if (action !== 'accept') {
              setOpen({ issue, action })
              return
            }
            void decide(issue, 'accept', {}).then((result) => {
              if (!result.ok)
                toast.error(`${issue.identifier} was not accepted`, {
                  description: result.message,
                })
              router.refresh()
            })
          })
        : definitionFor(),
    [canEdit, router]
  )
  return (
    <>
      <ListSection definition={definition} served={served}>
        {canEdit ? (
          <p className="text-fg-muted text-caption max-md:hidden">
            J and K move between issues. On the chosen one, 1 accepts, 2 marks a
            duplicate, 3 declines and H snoozes.
          </p>
        ) : null}
      </ListSection>
      {open ? (
        <TriageDialog
          key={`${open.issue.id}:${open.action}`}
          {...open}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  )
}
