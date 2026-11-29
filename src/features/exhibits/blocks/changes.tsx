import type {
  RichDocBeforeAfterData,
  RichDocChangeSummaryData,
} from '@876/projects/richdoc'

import { ExhibitTitle, RichText, label } from '../rich-text.js'

const KIND_ORDER = ['added', 'changed', 'fixed', 'removed'] as const

export function ChangeSummaryBlock({
  data,
}: {
  data: RichDocChangeSummaryData
}) {
  return (
    <div className="ex ex-changes">
      <ExhibitTitle value={data.title} />
      <div className="ex-change-groups">
        {KIND_ORDER.map((kind) => {
          const changes = data.changes.filter((change) => change.kind === kind)
          if (changes.length === 0) return null
          return (
            <section key={kind} className="ex-change-group" data-kind={kind}>
              <h4 className="ex-eyebrow">
                {label(kind)} <span className="ex-meta">{changes.length}</span>
              </h4>
              <ul>
                {changes.map((change, index) => (
                  <li key={index}>
                    <RichText value={change.summary} />
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function BeforeAfterBlock({ data }: { data: RichDocBeforeAfterData }) {
  return (
    <div className="ex ex-before-after">
      <ExhibitTitle value={data.title} />
      <div className="ex-pair">
        <section className="ex-before">
          <h4 className="ex-eyebrow">{data.before.label ?? 'Before'}</h4>
          <p>
            <RichText value={data.before.content} />
          </p>
        </section>
        <section className="ex-after">
          <h4 className="ex-eyebrow">{data.after.label ?? 'After'}</h4>
          <p>
            <RichText value={data.after.content} />
          </p>
        </section>
      </div>
    </div>
  )
}
