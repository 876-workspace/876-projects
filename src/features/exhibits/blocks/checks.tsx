import type {
  RichDocAcceptanceCriteriaData,
  RichDocVerificationData,
} from '@876/projects/richdoc'

import { RichText, STATUS_TONE, label } from '../rich-text.js'

type CheckData = RichDocAcceptanceCriteriaData | RichDocVerificationData

const GLYPH: Record<string, string> = {
  passed: 'M3.5 8.5l3 3 6-7',
  failed: 'M4 4l8 8M12 4l-8 8',
  pending: 'M8 4.5V8l2.5 1.5',
  waived: 'M4 8h8',
  skipped: 'M4 8h8',
}

function Checks({ data, heading }: { data: CheckData; heading: string }) {
  const counts = new Map<string, number>()
  for (const item of data.items)
    counts.set(item.status, (counts.get(item.status) ?? 0) + 1)
  return (
    <div className="ex ex-checks">
      <p className="ex-note-head">
        <span className="ex-eyebrow">{heading}</span>
        <span className="ex-meta">
          {[...counts].map(([status, n]) => `${n} ${status}`).join(' · ')}
        </span>
      </p>
      <ul className="ex-check-list">
        {data.items.map((item) => (
          <li
            key={item.id}
            data-tone={STATUS_TONE[item.status] ?? 'neutral'}
            data-status={item.status}
          >
            <svg
              className="ex-glyph"
              viewBox="0 0 16 16"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <circle cx="8" cy="8" r="7" />
              <path d={GLYPH[item.status] ?? GLYPH.pending} />
            </svg>
            <span className="ex-check-text">
              <RichText value={item.content} />
            </span>
            <span className="ex-check-status">{label(item.status)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function AcceptanceCriteriaBlock({
  data,
}: {
  data: RichDocAcceptanceCriteriaData
}) {
  return <Checks data={data} heading="Acceptance criteria" />
}

export function VerificationBlock({ data }: { data: RichDocVerificationData }) {
  return <Checks data={data} heading="Verification" />
}
