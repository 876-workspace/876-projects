import type {
  RichDocAssumptionData,
  RichDocDecisionData,
  RichDocRiskData,
} from '@876/projects/richdoc'
import { useEffect, useId, useMemo, useState } from 'react'

import { formatPointInTime } from '../time.js'
import {
  ExhibitTitle,
  RichText,
  STATUS_TONE,
  StatusTag,
  label,
} from '../rich-text.js'
import { useExhibitPlan } from '../plan-context.js'
import { planFeedbackClient } from '@/lib/client/plan-feedback'
import { Spinner } from '@/components/ui/components/spinner'

export function DecisionBlock({
  data,
  blockId,
}: {
  data: RichDocDecisionData
  blockId?: string
}) {
  const name = useId()
  const planContext = useExhibitPlan()
  const hasPersistence = Boolean(
    planContext?.projectId && planContext?.planId && planContext?.revisionId
  )
  const targetBlockId = blockId ?? 'decision'
  const feedback = planContext?.feedback
  const currentUserId = planContext?.currentUserId

  const [overrideSelected, setOverrideSelected] = useState<string | null>(null)
  const [fetchedSelected, setFetchedSelected] = useState('')
  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'failed'
  >('idle')

  const ambientSelected = useMemo(() => {
    if (!hasPersistence || !feedback) return ''
    const userDecisions = feedback.filter(
      (item) =>
        item.kind === 'decision' &&
        item.blockId === targetBlockId &&
        (!currentUserId || item.authorUserId === currentUserId)
    )
    const latest = userDecisions.at(-1)
    if (
      latest &&
      typeof latest.payload === 'object' &&
      latest.payload !== null &&
      'optionId' in latest.payload
    ) {
      return String((latest.payload as { optionId: string }).optionId)
    }
    return ''
  }, [hasPersistence, feedback, currentUserId, targetBlockId])

  // Fetch existing selection if not already in context
  useEffect(() => {
    if (
      !hasPersistence ||
      !planContext?.projectId ||
      !planContext?.planId ||
      !planContext?.revisionId ||
      planContext.feedback !== undefined
    ) {
      return
    }
    const {
      projectId,
      planId,
      revisionId,
      currentUserId: activeUserId,
    } = planContext
    const controller = new AbortController()
    let cancelled = false

    planFeedbackClient
      .list(projectId, planId, { revisionId }, controller.signal)
      .then((res) => {
        if (cancelled || !res.data) return
        const userDecisions = res.data.data.filter(
          (item) =>
            item.kind === 'decision' &&
            item.blockId === targetBlockId &&
            (!activeUserId || item.authorUserId === activeUserId)
        )
        const latest = userDecisions.at(-1)
        if (
          latest &&
          typeof latest.payload === 'object' &&
          latest.payload !== null &&
          'optionId' in latest.payload
        ) {
          setFetchedSelected(
            String((latest.payload as { optionId: string }).optionId)
          )
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [hasPersistence, planContext, targetBlockId])

  const selected = overrideSelected ?? (ambientSelected || fetchedSelected)

  const handleSelect = async (optionId: string) => {
    setOverrideSelected(optionId)
    if (
      !hasPersistence ||
      !planContext?.projectId ||
      !planContext?.planId ||
      !planContext?.revisionId
    ) {
      return
    }

    setSaveStatus('saving')
    const result = await planFeedbackClient.create(
      planContext.projectId,
      planContext.planId,
      {
        revisionId: planContext.revisionId,
        blockId: targetBlockId,
        kind: 'decision',
        payload: { optionId },
      }
    )

    if (result.error || !result.data) {
      setSaveStatus('failed')
    } else {
      setSaveStatus('saved')
      planContext.onFeedbackSaved?.(result.data)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('plan-feedback:created', { detail: result.data })
        )
      }
    }
  }

  const when =
    data.decidedAt === undefined ? null : formatPointInTime(data.decidedAt)
  return (
    <div
      className="ex ex-note"
      data-tone={STATUS_TONE[data.status] ?? 'neutral'}
    >
      <p className="ex-note-head">
        <span className="ex-eyebrow">Decision</span>
        <StatusTag
          status={data.status}
          tone={STATUS_TONE[data.status] ?? 'neutral'}
        />
        {data.decidedBy ? (
          <span className="ex-meta">{data.decidedBy}</span>
        ) : null}
        {when ? (
          when.iso ? (
            <time className="ex-meta" dateTime={when.iso}>
              {when.text}
            </time>
          ) : (
            <span className="ex-meta">{when.text}</span>
          )
        ) : null}
      </p>
      <ExhibitTitle value={data.title} />
      <p>
        <RichText value={data.content} />
      </p>
      {data.options && (
        <fieldset className="exhibit-options">
          <legend className="flex items-center">
            <span>Options</span>
            {hasPersistence && saveStatus === 'saving' && (
              <span
                role="status"
                className="text-fg-muted text-small ml-2 inline-flex items-center gap-1.5"
              >
                <Spinner decorative className="size-3" />
                Saving
              </span>
            )}
            {hasPersistence && saveStatus === 'failed' && (
              <span role="alert" className="text-bad text-small ml-2">
                Failed to save
              </span>
            )}
          </legend>
          {data.options.map((option) => (
            <label key={option.id} className="exhibit-option">
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={selected === option.id}
                onChange={() => void handleSelect(option.id)}
                onClick={() => {
                  if (saveStatus === 'failed') void handleSelect(option.id)
                }}
                data-decision-option-label={option.label}
              />
              <span>
                <span className="exhibit-option-label">{option.label}</span>
                {option.description ? (
                  <span className="exhibit-option-description">
                    {option.description}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  )
}

const SEVERITY_TONE = {
  low: 'neutral',
  medium: 'warn',
  high: 'bad',
  critical: 'bad',
} as const

export function RiskBlock({ data }: { data: RichDocRiskData }) {
  return (
    <div className="ex ex-note" data-tone={SEVERITY_TONE[data.severity]}>
      <p className="ex-note-head">
        <span className="ex-eyebrow">Risk</span>
        <StatusTag status={data.severity} tone={SEVERITY_TONE[data.severity]} />
      </p>
      <ExhibitTitle value={data.title} />
      <p>
        <RichText value={data.content} />
      </p>
      {data.mitigation ? (
        <p className="ex-mitigation">
          <span className="ex-eyebrow">Mitigation</span>{' '}
          <RichText value={data.mitigation} />
        </p>
      ) : null}
    </div>
  )
}

export function AssumptionBlock({ data }: { data: RichDocAssumptionData }) {
  const tone = STATUS_TONE[data.status] ?? 'neutral'
  return (
    <div className="ex ex-note" data-tone={tone}>
      <p className="ex-note-head">
        <span className="ex-eyebrow">{label(data.kind)}</span>
        <StatusTag status={data.status} tone={tone} />
      </p>
      <p>
        <RichText value={data.content} />
      </p>
    </div>
  )
}
