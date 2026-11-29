import type { RichDocComparisonData } from '@876/projects/richdoc'

import { ExhibitTitle, RichText } from '../rich-text.js'

export default function ComparisonBlock({
  data,
}: {
  data: RichDocComparisonData
}) {
  return (
    <div className="ex ex-comparison">
      <ExhibitTitle value={data.title} />
      <div
        className="ex-columns"
        style={{ '--ex-cols': data.columns.length } as React.CSSProperties}
      >
        {data.columns.map((column, index) => (
          <section key={index} className="ex-column">
            <h4 className="ex-column-head">
              <span
                className="ex-swatch"
                aria-hidden="true"
                style={{ background: `var(--projects-exhibit-${index + 1})` }}
              />
              <RichText value={column.heading} />
            </h4>
            <ul>
              {column.items.map((item, i) => (
                <li key={i}>
                  <RichText value={item} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
