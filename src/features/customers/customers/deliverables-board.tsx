import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import type { DeliverableDto } from '@876/projects/customers'
import { approvalsCentreHref } from '../data/hrefs.js'
import {
  DeliverableEvidenceForm,
  type CompleteEvidenceUpload,
  type StartEvidenceUpload,
} from './deliverable-evidence-form.js'
import { INPUT_CLASS, PRIMARY_BUTTON_CLASS, type FormAction } from './shared.js'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'
import { RecordFormSelect } from '@/features/pickers/record-select'

const columns = [
  ['planned', 'Planned'],
  ['in_progress', 'In progress'],
  ['ready_for_review', 'Ready for review'],
  ['accepted', 'Accepted'],
  ['rejected', 'Rejected'],
] as const

export function DeliverablesBoard({
  deliverables,
  projects,
  onCreate,
  onTransition,
  onStartEvidence,
  onCompleteEvidence,
  onAccept,
}: {
  deliverables: readonly DeliverableDto[]
  projects: readonly { projectId: string; project: { name: string } | null }[]
  onCreate: FormAction
  onTransition: FormAction
  onStartEvidence: StartEvidenceUpload
  onCompleteEvidence: CompleteEvidenceUpload
  onAccept: (id: string, subjectHash: string, fileId: string) => Promise<void>
}): ReactNode {
  return (
    <section
      className="space-y-3"
      aria-labelledby="deliverables-heading"
      data-testid="deliverables-board"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="deliverables-heading" className="text-base font-medium">
          Deliverables
        </h3>
        <a
          href={approvalsCentreHref()}
          className="text-primary text-xs hover:underline"
        >
          Approval centre
        </a>
      </div>
      {deliverables.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No deliverables recorded yet.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {columns.map(([status, label]) => (
            <div key={status} className="space-y-2 rounded border p-3">
              <h4 className="text-sm font-medium">{label}</h4>
              {deliverables
                .filter((item) => item.status === status)
                .map((item) => (
                  <article
                    key={item.id}
                    className="space-y-1 rounded border p-2 text-sm"
                  >
                    <p className="font-medium">{item.name}</p>
                    <p>{item.description}</p>
                    <p className="text-muted-foreground text-xs">
                      Project:{' '}
                      {recordDisplayName(
                        item.project?.name,
                        'Unavailable',
                        item.projectId
                      )}
                    </p>
                    {item.goalId ? (
                      <p className="text-xs">
                        Goal:{' '}
                        {recordDisplayName(
                          item.goal?.name,
                          'Unavailable',
                          item.goalId
                        )}
                      </p>
                    ) : null}
                    {item.releaseId ? (
                      <p className="text-xs">
                        Release:{' '}
                        {recordDisplayName(
                          item.release?.name,
                          'Unavailable',
                          item.releaseId
                        )}
                      </p>
                    ) : null}
                    {item.releaseIssues.map((issue) => (
                      <p key={issue.id} className="text-xs">
                        {issue.identifier} — {issue.title}
                      </p>
                    ))}
                    {item.status !== 'accepted' ? (
                      <form action={onTransition}>
                        <input type="hidden" name="id" value={item.id} />
                        <select
                          name="status"
                          aria-label={`Transition ${item.name}`}
                          className={INPUT_CLASS}
                        >
                          {(item.status === 'planned'
                            ? ['in_progress', 'ready_for_review']
                            : item.status === 'in_progress'
                              ? ['planned', 'ready_for_review']
                              : item.status === 'ready_for_review'
                                ? ['in_progress', 'rejected']
                                : ['in_progress', 'ready_for_review']
                          ).map((next) => (
                            <option key={next} value={next}>
                              {next.replaceAll('_', ' ')}
                            </option>
                          ))}
                        </select>
                        <button className={PRIMARY_BUTTON_CLASS}>
                          Transition
                        </button>
                      </form>
                    ) : null}
                    {item.status === 'ready_for_review' ? (
                      <DeliverableEvidenceForm
                        id={item.id}
                        name={item.name}
                        subjectHash={item.subjectHash}
                        start={onStartEvidence}
                        complete={onCompleteEvidence}
                        accept={onAccept}
                      />
                    ) : null}
                  </article>
                ))}
            </div>
          ))}
        </div>
      )}
      <GuardedForm
        action={onCreate}
        className="flex flex-wrap items-end gap-2 rounded border p-3"
        data-testid="create-deliverable-form"
      >
        <label>
          Project{' '}
          <RecordFormSelect
            kind="project"
            name="projectId"
            required
            aria-label="Project"
            placeholder="Select project"
            only={projects.map((project) => project.projectId)}
            options={projects.map((project) => ({
              value: project.projectId,
              name: recordDisplayName(
                project.project?.name,
                'Project unavailable',
                project.projectId
              ),
            }))}
          />
        </label>
        <label>
          Name <input name="name" required className={INPUT_CLASS} />
        </label>
        <label>
          Description <input name="description" className={INPUT_CLASS} />
        </label>
        <label>
          Goal ID <input name="goalId" className={INPUT_CLASS} />
        </label>
        <label>
          Release ID <input name="releaseId" className={INPUT_CLASS} />
        </label>
        <button className={PRIMARY_BUTTON_CLASS}>Create deliverable</button>
      </GuardedForm>
    </section>
  )
}
