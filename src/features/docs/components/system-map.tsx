import { recordDisplayName } from '@/lib/records/display-name'
import type { SystemMap } from '@876/projects/contracts'
import { docsEntityDepthVocabulary } from '@876/projects/docs-vocabulary'
import {
  softwareRelationVocabulary,
  softwareVocabulary,
} from '@876/projects/software-vocabulary'

import { entityNames, groupByProject, systemMapDiagram } from '../system-map.js'
import { DocsExhibit } from './docs-exhibit.js'

/** The organization's Applications, what depends on what, and the workflows that cross them. */
export function SystemMapView({ map }: { map: SystemMap }) {
  const names = entityNames(map.applications)
  const diagram = systemMapDiagram(map)
  return (
    <section
      aria-labelledby="system-map-heading"
      className="mb-10 flex flex-col gap-6"
    >
      <h2
        id="system-map-heading"
        className="text-fg text-[18px] font-semibold tracking-tight"
      >
        System map
      </h2>
      {groupByProject(map.applications).map((group) => (
        <div key={group.projectId} className="flex flex-col gap-3">
          <h3 className="text-fg-muted text-small font-medium">
            {group.projectName}
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {group.applications.map((application) => (
              <li
                key={application.entityId}
                className="border-line rounded-lg border p-4"
              >
                <p className="text-fg font-medium">{application.name}</p>
                <p className="text-fg-muted text-small mt-1">
                  {application.purpose ?? 'Not documented yet'}
                </p>
                <p
                  className="text-fg-muted text-small mt-2"
                  title={
                    docsEntityDepthVocabulary[application.docDepth].definition
                  }
                >
                  {application.docDepth}
                </p>
                {application.parts.length > 0 ? (
                  <ul className="mt-2 flex flex-col gap-1">
                    {application.parts.map((part) => (
                      <li key={part.entityId} className="text-small">
                        <span className="text-fg">{part.name}</span>{' '}
                        <span className="text-fg-muted">
                          {softwareVocabulary[part.kind].label.singular}
                        </span>
                        {part.summary ? (
                          <span className="text-fg-muted">
                            {' '}
                            · {part.summary}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {map.relations.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-fg text-[15px] font-semibold">
            What depends on what
          </h3>
          <table className="text-small w-full text-left">
            <thead className="text-fg-muted">
              <tr>
                <th className="py-1 pr-4 font-medium">From</th>
                <th className="py-1 pr-4 font-medium">Relation</th>
                <th className="py-1 font-medium">To</th>
              </tr>
            </thead>
            <tbody>
              {map.relations.map((relation, index) => (
                <tr key={index} className="border-line border-t">
                  <td className="py-1.5 pr-4">
                    {recordDisplayName(names.get(relation.fromEntityId), 'Unavailable entity', relation.fromEntityId)}
                  </td>
                  <td
                    className="py-1.5 pr-4"
                    title={softwareRelationVocabulary[relation.type].definition}
                  >
                    {relation.type}
                  </td>
                  <td className="py-1.5">
                    {relation.toEntityId === null
                      ? 'In another project'
                      : recordDisplayName(names.get(relation.toEntityId), 'Unavailable entity', relation.toEntityId)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {diagram ? (
        <DocsExhibit carrier="exhibit" id="diagram.flow" data={diagram} />
      ) : null}
      {map.endToEndWorkflows.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-fg text-[15px] font-semibold">
            End-to-end workflows
          </h3>
          <ul className="flex flex-col gap-1">
            {map.endToEndWorkflows.map((workflow) => (
              <li key={workflow.entityId} className="text-small">
                <span className="text-fg">{workflow.name}</span>{' '}
                <span className="text-fg-muted">
                  {workflow.projectKey} · {workflow.applications.join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
