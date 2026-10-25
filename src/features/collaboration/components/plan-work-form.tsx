'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { DocumentLink, Plan, PlanWorkInput } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { GOAL_LOWER, GOAL_SINGULAR } from '@/lib/goal-term'
import { WorkItemCombobox } from '@/features/projects/components/work-item-combobox'
import type { WorkItemOption } from '@/types/issues'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type WorkAction =
  | 'link-issue'
  | 'link-goal'
  | 'create-issues'
  | 'create-goal'
  | 'plan'

const LINK_RELATION = 'plans' as const

const NO_GOAL_VALUE = '__none__' as const

type WorkItemTypeOption = { key: string; label: string }

function dateToTimestamp(value: string): number | null {
  if (!value) return null
  const parsed = new Date(`${value}T00:00:00Z`).getTime()
  if (!Number.isFinite(parsed)) return null
  return Math.floor(parsed / 1000)
}

function dedupeLinks(links: DocumentLink[]): DocumentLink[] {
  const seen = new Set<string>()
  return links.filter((link) => {
    const key = JSON.stringify([link.targetType, link.targetId, link.relation])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function PlanWorkForm({
  projectId,
  initialPlan,
  goals,
  workItemTypes = [],
  goalOwnerField,
}: {
  projectId: string
  initialPlan: Plan
  goals: { id: string; label: string }[]
  workItemTypes?: WorkItemTypeOption[]
  goalOwnerField: ReactNode
}) {
  const goalNoun = GOAL_SINGULAR
  const goalLower = GOAL_LOWER
  const router = useRouter()
  const [plan, setPlan] = useState(initialPlan)
  const [action, setAction] = useState<WorkAction>('link-issue')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [linkIssue, setLinkIssue] = useState<WorkItemOption | null>(null)
  const [canonicalIssue, setCanonicalIssue] = useState<WorkItemOption | null>(
    null
  )
  // Exactly one Plan Goal association preselects its actual ID; zero or
  // several associations start undecided so the submit resolves (or requires)
  // a deliberate choice, including explicit No Goal.
  const planGoalIds = useMemo(() => {
    const ids: string[] = []
    for (const link of initialPlan.associations) {
      if (link.targetType === 'goal' && !ids.includes(link.targetId))
        ids.push(link.targetId)
    }
    return ids
  }, [initialPlan])
  const [hierarchyGoal, setHierarchyGoal] = useState(() =>
    planGoalIds.length === 1 ? (planGoalIds[0] ?? '') : ''
  )
  const [parentIssue, setParentIssue] = useState<WorkItemOption | null>(null)
  const [issueTypeKey, setIssueTypeKey] = useState('')

  function fail(message: string) {
    setPending(false)
    setError({ code: 'projects/plan-work-invalid', message })
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    let result
    if (action === 'link-issue' || action === 'link-goal') {
      const targetType = action === 'link-issue' ? 'issue' : 'goal'
      const targetId =
        action === 'link-issue'
          ? (linkIssue?.id ?? '')
          : String(data.get('targetId'))
      if (!targetId) {
        fail(
          action === 'link-issue'
            ? 'Choose an issue to link.'
            : `Choose a ${goalLower} to link.`
        )
        return
      }
      // Preserve every other association exactly once; an already-linked
      // target/relation collapses to one entry so the strict link schema
      // never sees a duplicate.
      const next = dedupeLinks([
        ...plan.associations.map(({ targetType, targetId, relation }) => ({
          targetType,
          targetId,
          relation,
        })),
        {
          targetType,
          targetId,
          relation: LINK_RELATION,
        },
      ])
      result = await plansClient.linksUpdate(projectId, plan.id, next)
    } else {
      let input: PlanWorkInput
      if (action === 'create-issues') {
        const titles = String(data.get('titles'))
          .split('\n')
          .map((title) => title.trim())
          .filter(Boolean)
        if (!titles.length) {
          fail('Add at least one issue title.')
          return
        }
        if (!issueTypeKey) {
          fail('Choose a work item type for the new issues.')
          return
        }
        // Hierarchy follows the IssueWorkPanel vocabulary: an optional
        // Goal and an optional parent Issue. A singly linked Plan
        // Goal is preselected and submitted as its actual ID; several
        // linked Goals require a deliberate choice, including No Goal.
        let goalId: string | null | undefined
        if (hierarchyGoal === '') {
          if (planGoalIds.length > 1) {
            fail(
              `Choose one linked ${goalNoun} or explicitly select No ${goalNoun}.`
            )
            return
          }
          goalId = planGoalIds[0] ?? undefined
        } else if (hierarchyGoal === NO_GOAL_VALUE) {
          goalId = null
        } else {
          goalId = hierarchyGoal
        }
        input = {
          action,
          items: titles.map((title) => ({ title, typeKey: issueTypeKey })),
          ...(goalId === undefined ? {} : { goalId }),
          ...(parentIssue ? { parentIssueId: parentIssue.id } : {}),
        }
      } else if (action === 'create-goal') {
        const description = String(data.get('description') ?? '').trim()
        const ownerUserId = String(data.get('ownerUserId') ?? '').trim()
        input = {
          action,
          name: String(data.get('name')),
          key: String(data.get('key')),
          description: description ? description : null,
          startDate: dateToTimestamp(String(data.get('startDate') ?? '')),
          targetDate: dateToTimestamp(String(data.get('targetDate') ?? '')),
          ...(ownerUserId ? { ownerUserId } : {}),
        }
      } else {
        if (!canonicalIssue) {
          fail('Choose an issue for the canonical plan.')
          return
        }
        input = {
          action: 'plan',
          issueId: canonicalIssue.id,
        }
      }
      result = await plansClient.createWork(projectId, plan.id, input)
    }
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/plan-work-failed',
          message: 'Work could not be linked.',
        }
      )
      return
    }
    setPlan(result.data)
    router.push(
      `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.id)}`
    )
    router.refresh()
  }
  const linkedIssueIds = plan.associations
    .filter((link) => link.targetType === 'issue')
    .map((link) => link.targetId)
  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-5">
      {error ? (
        <ProjectsNotice
          title="The work was not saved"
          description={error.message}
        />
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor="work-action" className="text-fg text-small font-medium">
          Action
        </label>
        <ProjectsNativeSelect
          id="work-action"
          value={action}
          onChange={(event) => setAction(event.target.value as WorkAction)}
          className="w-full"
        >
          <option value="link-issue">Link existing Issue</option>
          <option value="create-issues">Create Issue(s)</option>
          <option value="link-goal">Link existing {goalNoun}</option>
          <option value="create-goal">Create {goalNoun}</option>
          {plan.kind !== 'implementation' ? (
            <option value="plan">Create or replace canonical Issue Plan</option>
          ) : null}
        </ProjectsNativeSelect>
      </div>
      {action === 'link-issue' ? (
        <WorkItemCombobox
          projectId={projectId}
          excludedIds={linkedIssueIds}
          selectedItem={linkIssue}
          onSelect={setLinkIssue}
          onClear={() => setLinkIssue(null)}
          label="Issue"
          allowAllProjects={false}
          showSearchHint
        />
      ) : action === 'create-issues' ? (
        <>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="work-titles"
              className="text-fg text-small font-medium"
            >
              Issue titles · one per line, up to 20
            </label>
            <ProjectsTextarea
              id="work-titles"
              name="titles"
              required
              rows={6}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="work-type"
              className="text-fg text-small font-medium"
            >
              Work item type
            </label>
            <ProjectsNativeSelect
              id="work-type"
              value={issueTypeKey}
              onChange={(event) => setIssueTypeKey(event.target.value)}
              className="w-full"
            >
              <option value="">Choose…</option>
              {workItemTypes.map((type) => (
                <option key={type.key} value={type.key}>
                  {type.label}
                </option>
              ))}
            </ProjectsNativeSelect>
            <p className="text-fg-muted text-caption mt-1">
              Every new issue uses this configured type; it is submitted for
              each row.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="work-goal"
              className="text-fg text-small font-medium"
            >
              {goalNoun}
            </label>
            <ProjectsNativeSelect
              id="work-goal"
              value={hierarchyGoal}
              onChange={(event) => setHierarchyGoal(event.target.value)}
              className="w-full"
            >
              <option value="">Plan default</option>
              <option value={NO_GOAL_VALUE}>No {goalNoun}</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.label}
                </option>
              ))}
            </ProjectsNativeSelect>
            <p className="text-fg-muted text-caption mt-1">
              {planGoalIds.length === 1
                ? `Preselected from this Plan’s single linked ${goalLower}.`
                : planGoalIds.length > 1
                  ? `This Plan links several ${goalLower}s — choose one or No ${goalNoun}.`
                  : `New issues join the selected ${goalLower} so plan work keeps its ${goalLower} hierarchy.`}
            </p>
          </div>
          <WorkItemCombobox
            projectId={projectId}
            excludedIds={[]}
            selectedItem={parentIssue}
            onSelect={setParentIssue}
            onClear={() => setParentIssue(null)}
            label="Parent Issue (optional)"
            placeholder="Search a parent work item…"
            allowAllProjects={false}
            showSearchHint
          />
        </>
      ) : action === 'plan' ? (
        <>
          <WorkItemCombobox
            projectId={projectId}
            excludedIds={[]}
            selectedItem={canonicalIssue}
            onSelect={setCanonicalIssue}
            onClear={() => setCanonicalIssue(null)}
            label="Issue"
            allowAllProjects={false}
            showSearchHint
          />
          <p className="text-fg-muted text-small">
            This creates a new canonical revision from this Plan. Existing Run
            pins keep their exact revision.
          </p>
        </>
      ) : action === 'create-goal' ? (
        <>
          <p className="text-fg-muted text-small">
            Create a {goalNoun} for an observable result spanning several
            Issues.
          </p>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="goal-name"
              className="text-fg text-small font-medium"
            >
              Goal
            </label>
            <ProjectsInput
              id="goal-name"
              name="name"
              required
              maxLength={100}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="goal-key"
              className="text-fg text-small font-medium"
            >
              {goalNoun} key
            </label>
            <ProjectsInput
              id="goal-key"
              name="key"
              required
              pattern="[a-z][a-z0-9]*(-[a-z0-9]+)*"
              placeholder="rich-planning-v1"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="goal-description"
              className="text-fg text-small font-medium"
            >
              Description (optional)
            </label>
            <ProjectsTextarea
              id="goal-description"
              name="description"
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="goal-start"
                className="text-fg text-small font-medium"
              >
                Start date (optional)
              </label>
              <ProjectsInput
                id="goal-start"
                name="startDate"
                type="date"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="goal-target"
                className="text-fg text-small font-medium"
              >
                Target date (optional)
              </label>
              <ProjectsInput
                id="goal-target"
                name="targetDate"
                type="date"
              />
            </div>
          </div>
          {goalOwnerField}
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <label
            htmlFor="work-target"
            className="text-fg text-small font-medium"
          >
            Goal
          </label>
          <ProjectsNativeSelect
            id="work-target"
            name="targetId"
            required
            className="w-full"
          >
            <option value="">Choose…</option>
            {goals.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </ProjectsNativeSelect>
        </div>
      )}
      <div>
        <ProjectsButton type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save work'}
        </ProjectsButton>
      </div>
    </form>
  )
}
