import type { RichDocBlock } from '@876/projects/richdoc'

import { ExhibitTitle, RichText, STATUS_TONE, StatusTag } from '../rich-text.js'

type SequenceData = Extract<
  RichDocBlock,
  { type: 'implementation-sequence' }
>['data']

export default function SequenceBlock({ data }: { data: SequenceData }) {
  return (
    <div className="ex ex-sequence">
      <ExhibitTitle value={data.title} />
      <ol className="ex-steps">
        {data.steps.map((step, index) => (
          <li key={index} data-status={step.status ?? 'none'}>
            <span className="ex-step-num" aria-hidden="true">
              {index + 1}
            </span>
            <div className="ex-step-body">
              <p className="ex-step-label">
                <RichText value={step.label} />
                {step.status ? (
                  <StatusTag
                    status={step.status}
                    tone={STATUS_TONE[step.status] ?? 'neutral'}
                  />
                ) : null}
              </p>
              {step.detail ? (
                <p className="ex-step-detail">
                  <RichText value={step.detail} />
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
