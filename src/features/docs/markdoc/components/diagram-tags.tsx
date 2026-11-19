'use client'

import type { ReactNode } from 'react'
import { sequenceSchema, statesDiagramSchema } from '@876/projects/exhibits'

import SequenceExhibit from '@/features/exhibits/renderers/sequence'
import StatesExhibit from '@/features/exhibits/renderers/states'
import '@/features/exhibits/exhibits.css'

import type {
  ExtractedSequenceStepItem,
  ExtractedStateItem,
  ExtractedTransitionItem,
} from '../sanitize.js'

/**
 * Stateful lifecycle diagram (`{% state-machine %}`, spec §3.3 #11 & §4.2 #11):
 * renders `StatesExhibit`, a Statuses table, and a distinct "Changes that are
 * not allowed" table for `allowed=false` transitions.
 */
export function StateMachine({
  id,
  entity,
  initial,
  title,
  states = [],
  transitions = [],
}: {
  id?: string
  entity: string
  initial: string
  title?: string
  states?: ExtractedStateItem[]
  transitions?: ExtractedTransitionItem[]
}) {
  const allowedTransitions = transitions.filter((t) => t.allowed)
  const disallowedTransitions = transitions.filter((t) => !t.allowed)
  const stateLabelById = new Map(states.map((s) => [s.id, s.label]))

  const exhibitInput = {
    initial,
    states: states.map((s) => ({
      id: s.id,
      label: s.label,
      ...(s.terminal ? { terminal: true } : {}),
      ...(s.description ? { description: s.description } : {}),
    })),
    transitions: allowedTransitions.map((t) => ({
      from: t.from,
      to: t.to,
      event: t.event,
      ...(t.condition ? { condition: t.condition } : {}),
    })),
  }
  const parsedDiagram = statesDiagramSchema.safeParse(exhibitInput)

  return (
    <section
      id={id}
      data-markdoc-tag="state-machine"
      data-entity={entity}
      className="border-line my-4 flex flex-col gap-4 rounded-lg border p-4"
    >
      <header className="flex flex-wrap items-center gap-2">
        <p className="text-fg text-body font-semibold">
          {title ?? `${entity} lifecycle`}
        </p>
        <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5">
          {entity}
        </span>
      </header>

      {parsedDiagram.success ? (
        <div className="ex-body overflow-x-auto">
          <StatesExhibit data={parsedDiagram.data} />
        </div>
      ) : null}

      {states.length > 0 ? (
        <div>
          <p className="text-fg text-small mb-2 font-semibold">Statuses</p>
          <div className="border-line overflow-x-auto rounded-md border">
            <table className="text-small w-full border-collapse text-left">
              <thead className="bg-fg/[0.04]">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Meaning
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Allowed actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {states.map((state) => {
                  const outgoing = allowedTransitions.filter(
                    (t) => t.from === state.id
                  )
                  return (
                    <tr
                      key={state.id}
                      data-state-id={state.id}
                      className="border-line border-t align-top"
                    >
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-fg font-medium">
                            {state.label}
                          </span>
                          <code className="text-fg-muted text-caption font-mono">
                            {state.id}
                          </code>
                          {state.id === initial ? (
                            <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5">
                              Initial
                            </span>
                          ) : null}
                          {state.terminal ? (
                            <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
                              Terminal
                            </span>
                          ) : null}
                          {state.computedBadge ? (
                            <span className="bg-amber-500/12 text-amber-700 dark:text-amber-300 text-caption rounded px-1.5 py-0.5">
                              {state.computedBadge}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="text-fg-muted px-3 py-2">
                        {state.description || '—'}
                      </td>
                      <td className="text-fg-muted px-3 py-2">
                        {outgoing.length > 0 ? (
                          <ul className="flex flex-col gap-1">
                            {outgoing.map((t, index) => (
                              <li key={`${t.from}-${t.to}-${index}`}>
                                <span className="text-fg font-medium">
                                  {t.event}
                                </span>{' '}
                                → {stateLabelById.get(t.to) ?? t.to}
                                {t.condition ? ` (${t.condition})` : ''}
                                {t.sideEffects ? (
                                  <span className="text-caption block">
                                    {t.sideEffects}
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          'None'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {disallowedTransitions.length > 0 ? (
        <div data-testid="state-machine-disallowed">
          <p className="text-fg text-small mb-2 font-semibold">
            Changes that are not allowed
          </p>
          <div className="border-line overflow-x-auto rounded-md border">
            <table className="text-small w-full border-collapse text-left">
              <thead className="bg-fg/[0.04]">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    From
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    To
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Action
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {disallowedTransitions.map((t, index) => (
                  <tr
                    key={`${t.from}-${t.to}-${index}`}
                    className="border-line border-t align-top"
                  >
                    <td className="px-3 py-2">
                      {stateLabelById.get(t.from) ?? t.from}
                    </td>
                    <td className="px-3 py-2">
                      {stateLabelById.get(t.to) ?? t.to}
                    </td>
                    <td className="text-fg px-3 py-2 font-medium">
                      {t.event}
                    </td>
                    <td className="text-fg-muted px-3 py-2">
                      {t.reason || t.condition || 'Not allowed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  )
}

/** Direct renderer for `{% state %}` when instantiated outside `StateMachine`. */
export function State({
  id,
  label,
  terminal = false,
  computedBadge,
  children,
}: {
  id: string
  label: string
  terminal?: boolean
  computedBadge?: string
  children?: ReactNode
}) {
  return (
    <div id={id} data-markdoc-tag="state" className="text-small">
      <span className="font-medium">{label}</span>
      {terminal ? <span className="ml-1.5">(terminal)</span> : null}
      {computedBadge ? <span className="ml-1.5">{computedBadge}</span> : null}
      {children ? <span className="text-fg-muted ml-1.5">{children}</span> : null}
    </div>
  )
}

/** Direct renderer for `{% transition %}` when instantiated outside `StateMachine`. */
export function Transition({
  id,
  from,
  to,
  event,
  allowed = true,
  children,
}: {
  id?: string
  from: string
  to: string
  event: string
  allowed?: boolean
  children?: ReactNode
}) {
  return (
    <div id={id} data-markdoc-tag="transition" className="text-small">
      <span>
        {from} → {to}: {event}
      </span>
      {!allowed ? <span className="ml-1.5">(not allowed)</span> : null}
      {children ? <span className="text-fg-muted ml-1.5">{children}</span> : null}
    </div>
  )
}

/**
 * Interactive SVG + accessible `<ol>` sequence diagram (`{% sequence %}`,
 * spec §4.2 #16), backed by `src/features/exhibits/renderers/sequence.tsx`.
 */
export function Sequence({
  id,
  title,
  actors = [],
  caption,
  steps = [],
}: {
  id?: string
  title: string
  actors?: Array<{ id: string; label: string }>
  caption?: string
  steps?: ExtractedSequenceStepItem[]
}) {
  const parsed = sequenceSchema.safeParse({
    actors,
    messages: steps.map((step) => ({
      from: step.from,
      to: step.to,
      label: step.sync ? step.label : `${step.label} (async)`,
    })),
  })

  return (
    <figure
      id={id}
      data-markdoc-tag="sequence"
      className="border-line my-4 rounded-lg border p-4"
    >
      <figcaption className="mb-3">
        <p className="text-fg text-body font-semibold">{title}</p>
        {caption ? (
          <p className="text-fg-muted text-small mt-0.5">{caption}</p>
        ) : null}
      </figcaption>
      {parsed.success ? (
        <div className="ex-body overflow-x-auto [&_ol]:text-fg-muted [&_ol]:text-small [&_ol]:mt-3 [&_ol]:list-decimal [&_ol]:pl-5">
          <SequenceExhibit data={parsed.data} />
        </div>
      ) : (
        <ol className="text-fg-muted text-small list-decimal pl-5">
          {steps.map((step, index) => (
            <li key={index}>
              {step.from} → {step.to}: {step.label}
              {!step.sync ? ' (async)' : ''}
            </li>
          ))}
        </ol>
      )}
    </figure>
  )
}

/** Direct renderer for `{% sequence-step %}` when instantiated outside `Sequence`. */
export function SequenceStep({
  id,
  from,
  to,
  label,
  sync = true,
  children,
}: {
  id?: string
  from: string
  to: string
  label: string
  sync?: boolean
  children?: ReactNode
}) {
  return (
    <div id={id} data-markdoc-tag="sequence-step" className="text-small">
      <span>
        {from} → {to}: {label}
      </span>
      {!sync ? <span className="ml-1.5">(async)</span> : null}
      {children ? <span className="text-fg-muted ml-1.5">{children}</span> : null}
    </div>
  )
}
