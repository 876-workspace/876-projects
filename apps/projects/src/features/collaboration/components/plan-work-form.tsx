'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { DocumentLink, Plan, PlanWorkInput } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { WorkItemCombobox } from '@/features/projects/components/work-item-combobox'
import type { WorkItemOption } from '@/types/issues'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type WorkAction =
  | 'link-issue'
  | 'link-phase'
  | 'create-issues'
  | 'create-phase'
  | 'implementation-plan'

const LINK_RELATION = 'plans' as const

const NO_PHASE_VALUE = '__none__' as const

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
  phases,
  workItemTypes = [],
  phaseOwnerField,
}: {
  projectId: string
  initialPlan: Plan
  phases: { id: string; label: string }[]
  workItemTypes?: WorkItemTypeOption[]
  phaseOwnerField: ReactNode
}) {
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
  // Exactly one Plan Phase association preselects its actual ID; zero or
  // several associations start undecided so the submit resolves (or requires)
  // a deliberate choice, including explicit No Phase.
  const planPhaseIds = useMemo(() => {
    const ids: string[] = []
    for (const link of initialPlan.associations) {
      if (link.targetType === 'phase' && !ids.includes(link.targetId))
        ids.push(link.targetId)
    }
    return ids
  }, [initialPlan])
  const [hierarchyPhase, setHierarchyPhase] = useState(() =>
    planPhaseIds.length === 1 ? (planPhaseIds[0] ?? '') : ''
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
    if (action === 'link-issue' || action === 'link-phase') {
      const targetType = action === 'link-issue' ? 'issue' : 'phase'
      const targetId =
        action === 'link-issue'
          ? (linkIssue?.id ?? '')
          : String(data.get('targetId'))
      if (!targetId) {
        fail(
          action === 'link-issue'
            ? 'Choose an issue to link.'
            : 'Choose a phase to link.'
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
        // Project Phase and an optional parent Issue. A singly linked Plan
        // Phase is preselected and submitted as its actual ID; several
        // linked Phases require a deliberate choice, including No Phase.
        let phaseId: string | null | undefined
        if (hierarchyPhase === '') {
          if (planPhaseIds.length > 1) {
            fail(
              'Choose one linked Project Phase or explicitly select No Phase.'
            )
            return
          }
          phaseId = planPhaseIds[0] ?? undefined
        } else if (hierarchyPhase === NO_PHASE_VALUE) {
          phaseId = null
        } else {
          phaseId = hierarchyPhase
        }
        input = {
          action,
          items: titles.map((title) => ({ title, typeKey: issueTypeKey })),
          ...(phaseId === undefined ? {} : { phaseId }),
          ...(parentIssue ? { parentIssueId: parentIssue.id } : {}),
        }
      } else if (action === 'create-phase') {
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
          action: 'implementation-plan',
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
          <option value="link-phase">Link existing Phase</option>
          <option value="create-phase">Create Project Phase</option>
          {plan.kind !== 'implementation' ? (
            <option value="implementation-plan">
              Create or replace canonical Issue implementation plan
            </option>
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
              htmlFor="work-phase"
              className="text-fg text-[12.5px] font-medium"
            >
              Project Phase
            </label>
            <ProjectsNativeSelect
              id="work-phase"
              value={hierarchyPhase}
              onChange={(event) => setHierarchyPhase(event.target.value)}
              className="w-full"
            >
              <option value="">Plan default</option>
              <option value={NO_PHASE_VALUE}>No Phase</option>
              {phases.map((phase) => (
                <option key={phase.id} value={phase.id}>
                  {phase.label}
                </option>
              ))}
            </ProjectsNativeSelect>
            <p className="text-fg-muted mt-1 text-[11.5px]">
              {planPhaseIds.length === 1
                ? 'Preselected from this Plan’s single linked phase.'
                : planPhaseIds.length > 1
                  ? 'This Plan links several phases — choose one or No Phase.'
                  : 'New issues join the selected phase so plan work keeps its phase hierarchy.'}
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
      ) : action === 'implementation-plan' ? (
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
      ) : action === 'create-phase' ? (
        <>
          <p className="text-fg-muted text-[12.5px]">
            Create a Phase for a meaningful outcome spanning several Issues.
          </p>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="phase-name"
              className="text-fg text-[12.5px] font-medium"
            >
              Outcome
            </label>
            <ProjectsInput
              id="phase-name"
              name="name"
              required
              maxLength={100}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="phase-key"
              className="text-fg text-[12.5px] font-medium"
            >
              Phase key
            </label>
            <ProjectsInput
              id="phase-key"
              name="key"
              required
              pattern="[a-z][a-z0-9]*(-[a-z0-9]+)*"
              placeholder="rich-planning-v1"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="phase-description"
              className="text-fg text-[12.5px] font-medium"
            >
              Description (optional)
            </label>
            <ProjectsTextarea
              id="phase-description"
              name="description"
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="phase-start"
                className="text-fg text-[12.5px] font-medium"
              >
                Start date (optional)
              </label>
              <ProjectsInput id="phase-start" name="startDate" type="date" />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="phase-target"
                className="text-fg text-[12.5px] font-medium"
              >
                Target date (optional)
              </label>
              <ProjectsInput id="phase-target" name="targetDate" type="date" />
            </div>
          </div>
          {phaseOwnerField}
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <label
            htmlFor="work-target"
            className="text-fg text-[12.5px] font-medium"
          >
            Project Phase
          </label>
          <ProjectsNativeSelect
            id="work-target"
            name="targetId"
            required
            className="w-full"
          >
            <option value="">Choose…</option>
            {phases.map((option) => (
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
