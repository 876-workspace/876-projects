import type { RichDocApiSampleData } from '@876/projects/richdoc'

import { ExhibitTitle } from '../rich-text.js'

export default function ApiSampleBlock({
  data,
}: {
  data: RichDocApiSampleData
}) {
  const hasRequestLine =
    data.method !== undefined || data.endpoint !== undefined
  const language = data.language ? `rd-lang-${data.language}` : ''
  return (
    <div className="ex ex-api">
      <ExhibitTitle value={data.title} />
      {hasRequestLine ? (
        <p className="ex-request-line">
          <span className="ex-method" data-method={data.method ?? 'GET'}>
            {data.method ?? 'GET'}
          </span>
          <code>{data.endpoint ?? '/'}</code>
        </p>
      ) : null}
      <div className="ex-samples">
        {(['request', 'response'] as const).map((key) =>
          data[key] ? (
            <figure key={key} className="ex-sample">
              <figcaption className="ex-eyebrow">{key}</figcaption>
              <pre className="rd-code" tabIndex={0}>
                <code className={`rd-code ${language}`}>{data[key]}</code>
              </pre>
            </figure>
          ) : null
        )}
      </div>
    </div>
  )
}
