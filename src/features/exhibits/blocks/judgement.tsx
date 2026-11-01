import type {
  RichDocAssumptionData,
  RichDocDecisionData,
  RichDocRiskData,
} from '@876/projects/richdoc'
import { useId, useState } from 'react'

import { formatPointInTime } from '../time.js'
import {
  ExhibitTitle,
  RichText,
  STATUS_TONE,
  StatusTag,
  label,
} from '../rich-text.js'

export function DecisionBlock({ data }: { data: RichDocDecisionData }) {
  const name = useId()
  const [selected, setSelected] = useState('')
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
          <legend>Options</legend>
          {data.options.map((option) => (
            <label key={option.id} className="exhibit-option">
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={selected === option.id}
                onChange={() => setSelected(option.id)}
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
