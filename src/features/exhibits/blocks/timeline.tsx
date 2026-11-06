import type { RichDocTimelineData } from '@876/projects/richdoc'

import { ExhibitTitle, RichText, STATUS_TONE, StatusTag } from '../rich-text.js'
import { formatPointInTime } from '../time.js'

export default function TimelineBlock({ data }: { data: RichDocTimelineData }) {
  return (
    <div className="ex ex-timeline">
      <ExhibitTitle value={data.title} />
      <ol className="ex-track">
        {data.entries.map((entry, index) => {
          const when =
            entry.at === undefined ? null : formatPointInTime(entry.at)
          return (
            <li key={index} data-status={entry.status ?? 'none'}>
              <span className="ex-dot" aria-hidden="true" />
              <div className="ex-track-body">
                <p className="ex-track-head">
                  {when ? (
                    when.iso ? (
                      <time dateTime={when.iso}>{when.text}</time>
                    ) : (
                      <span className="ex-when">{when.text}</span>
                    )
                  ) : null}
                  {entry.status ? (
                    <StatusTag
                      status={entry.status}
                      tone={STATUS_TONE[entry.status] ?? 'neutral'}
                    />
                  ) : null}
                </p>
                <p className="ex-track-label">
                  <RichText value={entry.label} />
                </p>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
