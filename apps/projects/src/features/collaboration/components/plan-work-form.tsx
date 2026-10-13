'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { DocumentLink, Plan, PlanWorkInput } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { termLabel } from '@876/projects/vocabulary'
import { WorkItemCombobox } from '@/features/projects/components/work-item-combobox'
import type { WorkItemOption } from '@/types/issues'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type WorkAction =
  | 'link-issue'
  | 'link-milestone'
  | 'create-issues'
  | 'create-milestone'
  | 'plan'

const LINK_RELATION = 'plans' as const

const NO_MILESTONE_VALUE = '__none__' as const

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
  milestones,
  workItemTypes = [],
  milestoneOwnerField,
}: {
  projectId: string
  initialPlan: Plan
  milestones: { id: string; label: string }[]
  workItemTypes?: WorkItemTypeOption[]
  milestoneOwnerField: ReactNode
}) {
  const milestoneNoun = termLabel('milestone')
  const milestoneLower = milestoneNoun.toLowerCase()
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
  // Exactly one Plan Milestone association preselects its actual ID; zero or
  // several associations start undecided so the submit resolves (or requires)
  // a deliberate choice, including explicit No Milestone.
  const planMilestoneIds = useMemo(() => {
    const ids: string[] = []
    for (const link of initialPlan.associations) {
      if (link.targetType === 'milestone' && !ids.includes(link.targetId))
        ids.push(link.targetId)
    }
    return ids
  }, [initialPlan])
  const [hierarchyMilestone, setHierarchyMilestone] = useState(() =>
    planMilestoneIds.length === 1 ? (planMilestoneIds[0] ?? '') : ''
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
    if (action === 'link-issue' || action === 'link-milestone') {
      const targetType = action === 'link-issue' ? 'issue' : 'milestone'
      const targetId =
        action === 'link-issue'
          ? (linkIssue?.id ?? '')
          : String(data.get('targetId'))
      if (!targetId) {
        fail(
          action === 'link-issue'
            ? 'Choose an issue to link.'
            : `Choose a ${milestoneLower} to link.`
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
        // Milestone and an optional parent Issue. A singly linked Plan
        // Milestone is preselected and submitted as its actual ID; several
        // linked Milestones require a deliberate choice, including No Milestone.
        let milestoneId: string | null | undefined
        if (hierarchyMilestone === '') {
          if (planMilestoneIds.length > 1) {
            fail(
              `Choose one linked ${milestoneNoun} or explicitly select No ${milestoneNoun}.`
            )
            return
          }
          milestoneId = planMilestoneIds[0] ?? undefined
        } else if (hierarchyMilestone === NO_MILESTONE_VALUE) {
          milestoneId = null
        } else {
          milestoneId = hierarchyMilestone
        }
        input = {
          action,
          items: titles.map((title) => ({ title, typeKey: issueTypeKey })),
          ...(milestoneId === undefined ? {} : { milestoneId }),
          ...(parentIssue ? { parentIssueId: parentIssue.id } : {}),
        }
      } else if (action === 'create-milestone') {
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
        <label
          htmlFor="work-action"
          className="text-fg text-[12.5px] font-medium"
        >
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
          <option value="link-milestone">Link existing {milestoneNoun}</option>
          <option value="create-milestone">Create {milestoneNoun}</option>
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
              className="text-fg text-[12.5px] font-medium"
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
              className="text-fg text-[12.5px] font-medium"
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
            <p className="text-fg-muted mt-1 text-[11.5px]">
              Every new issue uses this configured type; it is submitted for
              each row.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="work-milestone"
              className="text-fg text-[12.5px] font-medium"
            >
              {milestoneNoun}
            </label>
            <ProjectsNativeSelect
              id="work-milestone"
              value={hierarchyMilestone}
              onChange={(event) => setHierarchyMilestone(event.target.value)}
              className="w-full"
            >
              <option value="">Plan default</option>
              <option value={NO_MILESTONE_VALUE}>No {milestoneNoun}</option>
              {milestones.map((milestone) => (
                <option key={milestone.id} value={milestone.id}>
                  {milestone.label}
                </option>
              ))}
            </ProjectsNativeSelect>
            <p className="text-fg-muted mt-1 text-[11.5px]">
              {planMilestoneIds.length === 1
                ? `Preselected from this Plan’s single linked ${milestoneLower}.`
                : planMilestoneIds.length > 1
                  ? `This Plan links several ${milestoneLower}s — choose one or No ${milestoneNoun}.`
                  : `New issues join the selected ${milestoneLower} so plan work keeps its ${milestoneLower} hierarchy.`}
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
          <p className="text-fg-muted text-[12.5px]">
            This creates a new canonical revision from this Plan. Existing Run
            pins keep their exact revision.
          </p>
        </>
      ) : action === 'create-milestone' ? (
        <>
          <p className="text-fg-muted text-[12.5px]">
            Create a {milestoneNoun} for an observable result spanning several
            Issues.
          </p>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="milestone-name"
              className="text-fg text-[12.5px] font-medium"
            >
              Milestone
            </label>
            <ProjectsInput
              id="milestone-name"
              name="name"
              required
              maxLength={100}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="milestone-key"
              className="text-fg text-[12.5px] font-medium"
            >
              {milestoneNoun} key
            </label>
            <ProjectsInput
              id="milestone-key"
              name="key"
              required
              pattern="[a-z][a-z0-9]*(-[a-z0-9]+)*"
              placeholder="rich-planning-v1"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="milestone-description"
              className="text-fg text-[12.5px] font-medium"
            >
              Description (optional)
            </label>
            <ProjectsTextarea
              id="milestone-description"
              name="description"
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="milestone-start"
                className="text-fg text-[12.5px] font-medium"
              >
                Start date (optional)
              </label>
              <ProjectsInput
                id="milestone-start"
                name="startDate"
                type="date"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="milestone-target"
                className="text-fg text-[12.5px] font-medium"
              >
                Target date (optional)
              </label>
              <ProjectsInput
                id="milestone-target"
                name="targetDate"
                type="date"
              />
            </div>
          </div>
          {milestoneOwnerField}
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <label
            htmlFor="work-target"
            className="text-fg text-[12.5px] font-medium"
          >
            Milestone
          </label>
          <ProjectsNativeSelect
            id="work-target"
            name="targetId"
            required
            className="w-full"
          >
            <option value="">Choose…</option>
            {milestones.map((option) => (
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
