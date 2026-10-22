import type { ReactNode } from 'react'
import {
  referenceSnapshotSchema,
  type DocsSection,
} from '@876/projects/contracts'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DocsApiExplorer } from './docs-api-explorer'

export const DOCS_REFERENCE_RENDERER_VERSION = '1'

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function valueText(value: unknown): string {
  if (value === undefined || value === null) return '—'
  return (typeof value === 'string' ? value : JSON.stringify(value)).slice(
    0,
    1000
  )
}

function resolveReference(
  input: unknown,
  document: unknown,
  depth = 0
): Record<string, unknown> | null {
  const value = record(input)
  if (
    !value ||
    typeof value.$ref !== 'string' ||
    !value.$ref.startsWith('#/') ||
    depth === 8
  )
    return value
  let resolved: unknown = document
  for (const key of value.$ref.slice(2).split('/'))
    resolved = record(resolved)?.[key.replace(/~1/g, '/').replace(/~0/g, '~')]
  return { ...resolveReference(resolved, document, depth + 1), ...value }
}

function schemaType(schema: Record<string, unknown>, depth = 0): string {
  if (depth > 8) return '…'
  if (typeof schema.$ref === 'string') return schema.$ref.split('/').at(-1)!
  if (Array.isArray(schema.enum)) return schema.enum.map(valueText).join(' | ')
  if (schema.const !== undefined) return valueText(schema.const)
  if (
    Array.isArray(schema.oneOf) ||
    Array.isArray(schema.anyOf) ||
    Array.isArray(schema.allOf)
  )
    return ((schema.oneOf ?? schema.anyOf ?? schema.allOf) as unknown[])
      .slice(0, 30)
      .map((item) => schemaType(record(item) ?? {}, depth + 1))
      .join(schema.allOf ? ' & ' : ' | ')
  if (Array.isArray(schema.type)) return schema.type.map(valueText).join(' | ')
  if (schema.type === 'array')
    return `${schemaType(record(schema.items) ?? {}, depth + 1)}[]`
  return typeof schema.type === 'string'
    ? schema.type
    : record(schema.properties)
      ? 'object'
      : 'value'
}

function ReferenceTable({
  headings,
  rows,
}: {
  headings: string[]
  rows: ReactNode[][]
}) {
  return (
    <div className="border-line my-3 overflow-x-auto rounded-md border">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-fg/[0.04]">
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col" className="px-3 py-2 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-line border-t align-top">
              {row.map((cell, column) => (
                <td key={column} className="px-3 py-2 break-words">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PropertyTable({
  schema,
  document,
}: {
  schema: unknown
  document?: unknown
}) {
  const rows: ReactNode[][] = []
  let truncated = false
  function visit(
    input: unknown,
    prefix: string,
    required: boolean,
    depth: number
  ) {
    if (rows.length >= 200 || depth > 8) {
      truncated = true
      return
    }
    const value = resolveReference(input, document ?? schema)
    if (!value) return
    const properties = record(value.properties)
    if (prefix || !properties)
      rows.push([
        <code key="name">{prefix || 'value'}</code>,
        <code key="type">{schemaType(value)}</code>,
        required ? 'Required' : 'Optional',
        <span key="description">
          {typeof value.description === 'string' ? value.description : ''}
          {value.default !== undefined
            ? ` Default: ${valueText(value.default)}.`
            : ''}
          {typeof value.format === 'string' ? ` Format: ${value.format}.` : ''}
          {[
            'minimum',
            'maximum',
            'minLength',
            'maxLength',
            'pattern',
            'minItems',
            'maxItems',
          ]
            .map((key) =>
              value[key] !== undefined
                ? ` ${key}: ${valueText(value[key])}.`
                : ''
            )
            .join('')}
        </span>,
      ])
    if (properties)
      for (const [key, child] of Object.entries(properties))
        visit(
          child,
          prefix ? `${prefix}.${key}` : key,
          Array.isArray(value.required) && value.required.includes(key),
          depth + 1
        )
    for (const keyword of ['allOf', 'oneOf', 'anyOf']) {
      const variants = value[keyword]
      if (Array.isArray(variants))
        for (const [index, variant] of variants.slice(0, 30).entries())
          visit(
            variant,
            `${prefix || 'value'}.${keyword}[${index}]`,
            false,
            depth + 1
          )
    }
    if (value.type === 'array' && record(value.items)?.properties)
      visit(value.items, `${prefix}[]`, required, depth + 1)
  }
  visit(schema, '', false, 0)
  if (!rows.length)
    return <p className="text-fg-muted text-[13px]">No properties.</p>
  return (
    <>
      <ReferenceTable
        headings={['Property', 'Type', 'Requirement', 'Description']}
        rows={rows}
      />
      {truncated ? (
        <p className="text-fg-muted text-[12px]">
          Schema preview is limited to 200 properties and 8 levels.
        </p>
      ) : null}
    </>
  )
}

function CommandFields({ fields }: { fields: unknown }) {
  if (!Array.isArray(fields)) return <PropertyTable schema={fields} />
  return (
    <>
      <ReferenceTable
        headings={['Name', 'Type', 'Requirement', 'Description']}
        rows={fields.slice(0, 200).map((field) => {
          const value = record(field)
          if (!value) return [valueText(field), 'value', 'Optional', '']
          return [
            valueText(value.name ?? value.flags),
            schemaType(value),
            value.required === true ? 'Required' : 'Optional',
            `${valueText(value.description)}${value.default !== undefined ? ` Default: ${valueText(value.default)}.` : ''}`,
          ]
        })}
      />
      {fields.length > 200 ? (
        <p className="text-fg-muted text-[12px]">
          Showing the first 200 entries.
        </p>
      ) : null}
    </>
  )
}

/** One bounded block for a machine-provided sample output or value. */
function SampleBlock({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) return null
  return (
    <>
      <h4 className="mt-3 text-[13px] font-medium">{label}</h4>
      <pre className="border-line bg-fg/[0.04] mt-2 max-h-[24rem] overflow-auto rounded border p-3 text-[12px] break-words whitespace-pre-wrap">
        {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
      </pre>
    </>
  )
}

function SchemaContent({
  content,
  document,
}: {
  content: unknown
  document?: unknown
}) {
  const body = record(content)
  if (!body)
    return (
      <p className="text-fg-muted mt-2 text-[13px]">No structured content.</p>
    )
  const entries = Object.entries(body)
  return (
    <>
      {entries.map(([mediaType, media]) => {
        const mediaBody = record(media) ?? {}
        return (
          <div key={mediaType}>
            <h5 className="mt-3 font-mono text-[12px]">{mediaType}</h5>
            <PropertyTable schema={mediaBody.schema} document={document} />
            <SampleBlock label="Example" value={mediaBody.example} />
            {mediaBody.example === undefined &&
            Array.isArray(mediaBody.examples) &&
            (mediaBody.examples as unknown[]).length > 0 ? (
              <>
                <h4 className="mt-3 text-[13px] font-medium">Examples</h4>
                {(mediaBody.examples as unknown[])
                  .slice(0, 10)
                  .map((example, index) => (
                    <pre
                      key={index}
                      className="border-line bg-fg/[0.04] mt-2 overflow-x-auto rounded border p-3 text-[12px]"
                    >
                      {JSON.stringify(example, null, 2)}
                    </pre>
                  ))}
              </>
            ) : null}
          </div>
        )
      })}
    </>
  )
}

function ReferenceExamples({ schema }: { schema: unknown }) {
  const examples = record(schema)?.examples
  if (!Array.isArray(examples) || !examples.length) return null
  return (
    <details className="border-line mt-3 rounded border p-3">
      <summary className="cursor-pointer text-[13px]">Examples</summary>
      {examples.slice(0, 10).map((example, index) => (
        <pre
          key={index}
          className="bg-fg/[0.04] mt-2 overflow-x-auto rounded p-3 text-[12px]"
        >
          {JSON.stringify(example, null, 2)}
        </pre>
      ))}
    </details>
  )
}

/**
 * Storybook links render only when the deployment explicitly configures a
 * hosted Storybook base URL. A component name is never enough to invent a
 * URL, so without configuration there is no link. Resolved per render so a
 * deployment can configure the base URL without a bundle change.
 */
function storybookBaseUrl(): string | null {
  const raw = process.env.DOCS_STORYBOOK_BASE_URL
  if (!raw || !/^https:\/\//.test(raw)) return null
  return raw
}

export function DocsReference({
  generated,
  errorsHref,
}: {
  generated: NonNullable<DocsSection['generated']>
  errorsHref?: string
}) {
  let content: ReactNode
  let parsed: ReturnType<typeof referenceSnapshotSchema.parse> | null = null
  try {
    parsed = referenceSnapshotSchema.parse({
      rendererKey: generated.rendererKey,
      snapshot: generated.snapshot,
    })
  } catch {
    content = (
      <ProjectsNotice
        title="This generated reference is malformed and cannot be rendered."
        tone="error"
      >
        <p className="text-fg-muted mt-1">
          The stored snapshot for section “{generated.rendererKey}” failed
          validation. This is a data corruption signal, not an empty reference:
          regenerate the section from a verified source snapshot.
        </p>
      </ProjectsNotice>
    )
  }
  if (parsed) {
    const reference = parsed
    switch (reference.rendererKey) {
      case 'error-catalog': {
        const entries = reference.snapshot.errors
        const documented = entries.filter(
          (entry) =>
            entry.annotation?.meaning &&
            entry.annotation.trigger &&
            entry.annotation.recovery
        ).length
        content = (
          <div>
            <p className="text-fg-muted text-[12px]">
              {entries.length} errors · {documented} documented ·{' '}
              {entries.length - documented} need descriptions
            </p>
            {[...new Set(entries.map((entry) => entry.domain))]
              .sort()
              .map((domain) => (
                <section key={domain} className="mt-6">
                  <h3 className="text-fg font-medium">{domain}</h3>
                  {entries
                    .filter((entry) => entry.domain === domain)
                    .map((entry) => (
                      <section
                        key={entry.code}
                        id={`error-${encodeURIComponent(entry.code)}`}
                        className="border-line mt-4 border-t pt-4"
                      >
                        <h4 className="font-mono text-[13px]">
                          <a href={`#error-${encodeURIComponent(entry.code)}`}>
                            {entry.code}
                          </a>
                        </h4>
                        <p>{entry.message}</p>
                        {entry.renamedTo ? (
                          <p>
                            Replaced by{' '}
                            {entries.some(
                              (candidate) => candidate.code === entry.renamedTo
                            ) ? (
                              <a
                                className="underline"
                                href={`#error-${encodeURIComponent(entry.renamedTo)}`}
                              >
                                {entry.renamedTo}
                              </a>
                            ) : (
                              <code>{entry.renamedTo}</code>
                            )}
                            .
                          </p>
                        ) : null}
                        <p className="text-fg-muted text-[12px]">
                          {entry.status ?? 'No HTTP status'} · {entry.state}
                          {entry.retryable === null
                            ? ''
                            : entry.retryable
                              ? ' · Retryable'
                              : ' · Not retryable'}
                        </p>
                        {entry.annotation?.meaning ? (
                          <p className="mt-2">{entry.annotation.meaning}</p>
                        ) : null}
                        {entry.annotationProvenance?.origin ===
                          'agent-inferred' &&
                        entry.annotationProvenance.reviewState !==
                          'reviewed' ? (
                          <p className="text-fg-muted text-[12px]">Inferred</p>
                        ) : null}
                        {entry.annotation?.trigger ? (
                          <p className="mt-2">
                            Trigger: {entry.annotation.trigger}
                          </p>
                        ) : null}
                        <p className="mt-2">
                          {entry.annotation?.recovery
                            ? `Recovery: ${entry.annotation.recovery}`
                            : 'Needs a recovery description.'}
                        </p>
                        {entry.annotation?.notes ? (
                          <p className="text-fg-muted mt-2">
                            {entry.annotation.notes}
                          </p>
                        ) : null}
                      </section>
                    ))}
                </section>
              ))}
          </div>
        )
        break
      }
      case 'mcp-tool-registry':
        content = reference.snapshot.tools.map((tool) => (
          <section key={tool.name} className="mt-5">
            <h3 className="font-mono text-[16px] font-semibold">{tool.name}</h3>
            {tool.description ? (
              <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-line">
                {tool.description}
              </p>
            ) : null}
            <h4 className="mt-4 text-[13px] font-medium">Input</h4>
            <PropertyTable schema={tool.inputSchema} />
            <ReferenceExamples schema={tool.inputSchema} />
            {tool.outputSchema ? (
              <>
                <h4 className="mt-4 text-[13px] font-medium">Output</h4>
                <PropertyTable schema={tool.outputSchema} />
                <ReferenceExamples schema={tool.outputSchema} />
              </>
            ) : null}
          </section>
        ))
        break
      case 'openapi': {
        const operations = reference.snapshot.operations
        content = (
          <>
            {reference.snapshot.document ? (
              <DocsApiExplorer document={reference.snapshot.document} />
            ) : null}
            {operations.map((operation) => {
              const responses = Object.entries(
                record(operation.responses) ?? {}
              ).map(
                ([status, response]) =>
                  [
                    status,
                    resolveReference(response, reference.snapshot.document),
                  ] as const
              )
              const successResponses = responses.filter(([status]) =>
                /^2/.test(status)
              )
              const errorResponses = responses.filter(([status]) =>
                /^[45]/.test(status)
              )
              const otherResponses = responses.filter(
                ([status]) => !/^2/.test(status) && !/^[45]/.test(status)
              )
              const renderResponse = ([
                status,
                response,
              ]: (typeof responses)[number]) => (
                <details
                  key={status}
                  className="border-line mt-2 rounded border p-3"
                  open={/^2/.test(status)}
                >
                  <summary className="cursor-pointer text-[13px] font-medium">
                    <span
                      className={`mr-2 inline-block rounded px-1.5 py-0.5 font-mono text-[11px] ${
                        /^2/.test(status)
                          ? 'bg-fg/[0.08]'
                          : /^[45]/.test(status)
                            ? 'bg-bad-soft'
                            : 'bg-fg/[0.05]'
                      }`}
                    >
                      {status}
                    </span>
                    {record(response)?.description
                      ? valueText(record(response)!.description)
                      : ''}
                  </summary>
                  <SchemaContent
                    content={record(response)?.content}
                    document={reference.snapshot.document}
                  />
                  {errorsHref &&
                  Array.isArray(record(response)?.['x-error-codes']) ? (
                    <ul>
                      {(record(response)!['x-error-codes'] as unknown[])
                        .filter(
                          (code): code is string => typeof code === 'string'
                        )
                        .map((code) => (
                          <li key={code}>
                            <a
                              className="underline"
                              href={`${errorsHref}#error-${encodeURIComponent(code)}`}
                            >
                              {code}
                            </a>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </details>
              )
              return (
                <section key={operation.operationId} className="mt-5">
                  <h3 className="flex flex-wrap items-center gap-2 font-mono text-[15px] font-semibold">
                    <span className="bg-fg/[0.08] rounded px-2 py-1 text-[12px]">
                      {operation.method.toUpperCase()}
                    </span>
                    {operation.path}
                  </h3>
                  {operation.summary ? (
                    <p className="mt-2 text-[13px]">{operation.summary}</p>
                  ) : null}
                  {operation.scopes?.length ? (
                    <p className="mt-2 text-[12px]">
                      Required scopes: {operation.scopes.join(', ')}
                    </p>
                  ) : null}
                  {Array.isArray(operation.parameters) &&
                  operation.parameters.length ? (
                    <>
                      <h4 className="mt-4 text-[13px] font-medium">
                        Parameters
                      </h4>
                      <ReferenceTable
                        headings={[
                          'Name',
                          'Location',
                          'Type',
                          'Requirement',
                          'Description',
                        ]}
                        rows={operation.parameters.map((parameter) => {
                          const item =
                            resolveReference(
                              parameter,
                              reference.snapshot.document
                            ) ?? {}
                          return [
                            valueText(item.name),
                            valueText(item.in),
                            schemaType(record(item.schema) ?? {}),
                            item.required ? 'Required' : 'Optional',
                            valueText(item.description),
                          ]
                        })}
                      />
                    </>
                  ) : null}
                  {operation.requestBody ? (
                    <>
                      <h4 className="mt-4 text-[13px] font-medium">Request</h4>
                      <SchemaContent
                        content={
                          resolveReference(
                            operation.requestBody,
                            reference.snapshot.document
                          )?.content
                        }
                        document={reference.snapshot.document}
                      />
                    </>
                  ) : null}
                  {successResponses.length + errorResponses.length > 0 ? (
                    <>
                      <h4 className="mt-4 text-[13px] font-medium">
                        Responses
                      </h4>
                      <p className="text-fg-muted mt-1 text-[12px]">
                        {successResponses.length} success
                        {errorResponses.length
                          ? ` · ${errorResponses.length} error cases`
                          : ''}
                      </p>
                      {successResponses.map(renderResponse)}
                      {otherResponses.map(renderResponse)}
                      {errorResponses.length ? (
                        <>
                          <h5 className="text-fg-muted mt-3 text-[12px] font-medium tracking-wide uppercase">
                            Errors
                          </h5>
                          {errorResponses.map(renderResponse)}
                        </>
                      ) : null}
                    </>
                  ) : null}
                  {Array.isArray(operation.security) &&
                  operation.security.length ? (
                    <>
                      <h4 className="mt-4 text-[13px] font-medium">
                        Authentication
                      </h4>
                      <ul className="mt-2 text-[13px]">
                        {operation.security.map((security, index) => (
                          <li key={index}>
                            {Object.entries(record(security) ?? {})
                              .map(
                                ([scheme, scopes]) =>
                                  `${scheme}${Array.isArray(scopes) && scopes.length ? ` (scopes: ${scopes.join(', ')})` : ''}`
                              )
                              .join(' + ') || 'Anonymous access'}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </section>
              )
            })}
          </>
        )
        break
      }
      case 'config':
        content = reference.snapshot.schemas.map((schema) => (
          <section key={schema.name} className="mt-5">
            <h3 className="font-medium">{schema.name}</h3>
            <ReferenceTable
              headings={[
                'Key',
                'Type',
                'Requirement',
                'Default',
                'Description',
              ]}
              rows={schema.properties.map((property) => [
                <code key="key">{property.key}</code>,
                property.type,
                property.required ? 'Required' : 'Optional',
                valueText(property.default),
                property.description,
              ])}
            />
          </section>
        ))
        break
      case 'schema':
        content = reference.snapshot.models.map((model) => (
          <section key={model.name} className="mt-5">
            <h3 className="font-medium">{model.name}</h3>
            <ReferenceTable
              headings={[
                'Field',
                'Type',
                'Requirement',
                'Description',
                'Constraints',
              ]}
              rows={model.fields.map((field) => [
                <code key="name">{field.name}</code>,
                field.type,
                field.required ? 'Required' : 'Optional',
                field.description,
                valueText(field.constraints),
              ])}
            />
          </section>
        ))
        break
      case 'typedoc':
        content = (
          <>
            {reference.snapshot.package ? (
              <p className="text-fg-muted mb-3 font-mono text-[12px]">
                {reference.snapshot.package}
              </p>
            ) : null}
            {reference.snapshot.symbols.map((symbol) => (
              <section key={symbol.name} className="mt-5">
                <h3 className="font-mono font-medium">
                  {symbol.name}
                  {symbol.kind ? (
                    <span className="text-fg-muted ml-2 text-[12px] font-medium">
                      {symbol.kind}
                    </span>
                  ) : null}
                </h3>
                <pre className="bg-fg/[0.04] mt-2 overflow-x-auto rounded p-3 text-[13px]">
                  {symbol.signature}
                </pre>
                {symbol.description ? (
                  <p className="mt-2 text-[13px]">{symbol.description}</p>
                ) : null}
              </section>
            ))}
          </>
        )
        break
      case 'cli':
        content = reference.snapshot.commands.map((command) => (
          <section key={command.name} className="mt-5">
            <h3 className="font-mono font-medium">
              {reference.snapshot.bin} {command.name}
            </h3>
            {command.description ? (
              <p className="mt-2 text-[13px]">{command.description}</p>
            ) : null}
            {command.args ? (
              <>
                <h4 className="mt-3 text-[13px]">Arguments</h4>
                <CommandFields fields={command.args} />
              </>
            ) : null}
            {command.options ? (
              <>
                <h4 className="mt-3 text-[13px]">Options</h4>
                <CommandFields fields={command.options} />
              </>
            ) : null}
            <SampleBlock label="Output" value={command.output} />
          </section>
        ))
        break
      case 'job-registry':
        content = reference.snapshot.jobs.map((job) => (
          <section key={job.name} className="mt-5">
            <h3 className="font-mono font-medium">{job.name}</h3>
            {job.description ? (
              <p className="mt-2 text-[13px]">{job.description}</p>
            ) : null}
            {job.schedule ? (
              <p className="mt-2 font-mono text-[12px]">{job.schedule}</p>
            ) : null}
            <PropertyTable schema={job.payload} />
          </section>
        ))
        break
      case 'storybook': {
        const storybook = storybookBaseUrl()
        content = (
          <>
            {storybook ? (
              <p className="text-fg-muted mb-3 text-[13px]">
                Browsable variants live in the project{' '}
                <a
                  href={storybook}
                  className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Storybook
                </a>
                .
              </p>
            ) : null}
            {reference.snapshot.components.map((component) => (
              <section key={component.name} className="mt-5">
                <h3 className="font-medium">{component.name}</h3>
                <ul className="divide-line mt-2 divide-y">
                  {component.stories.map((story) => (
                    <li key={story.name} className="py-2">
                      <p className="text-[13px] font-medium">
                        {story.name}
                        {story.description ? (
                          <span className="text-fg-muted font-normal">
                            {' · '}
                            {story.description}
                          </span>
                        ) : null}
                      </p>
                      {story.props !== undefined ? (
                        <div className="mt-1">
                          <PropertyTable schema={story.props} />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )
        break
      }
    }
  }
  return (
    <div data-renderer-version={DOCS_REFERENCE_RENDERER_VERSION}>{content}</div>
  )
}
