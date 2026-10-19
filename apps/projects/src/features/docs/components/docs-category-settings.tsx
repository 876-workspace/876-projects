'use client'

import { useState } from 'react'
import {
  DOCS_ARCHETYPES,
  DEFAULT_ARCHETYPE_GROUPS,
  type DocsArchetype,
  type DocsProjectConfig,
} from '@876/projects/contracts'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

const LABELS: Record<DocsArchetype, string> = {
  'api-first': 'API-first',
  'ui-first': 'UI-first',
  service: 'Service',
  cli: 'CLI',
  sdk: 'SDK',
  desktop: 'Desktop',
  'projects-app': '876 Projects',
}

export function DocsCategorySettings({
  projectId,
  initial,
}: {
  projectId: string
  initial: DocsProjectConfig
}) {
  const [selected, setSelected] = useState<DocsArchetype[]>(initial.archetypes)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function toggle(archetype: DocsArchetype, checked: boolean) {
    setSelected((current) =>
      checked
        ? [...new Set([...current, archetype])]
        : current.filter((entry) => entry !== archetype)
    )
  }

  async function save() {
    if (selected.length === 0) {
      setError('Choose at least one documentation archetype.')
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    const result = await client.docs.updateProjectConfig(projectId, {
      archetypes: selected,
    })
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    setSelected(result.data.archetypes)
    setMessage('Category defaults saved for this project.')
  }

  const groups = selected.flatMap((archetype) =>
    DEFAULT_ARCHETYPE_GROUPS[archetype].map((group) => ({ archetype, group }))
  )
  const uniqueGroups = [...new Set(groups.map(({ group }) => group))]

  return (
    <section
      aria-labelledby="docs-category-settings"
      className="border-line rounded-lg border p-4"
    >
      <h2
        id="docs-category-settings"
        className="text-fg text-[15px] font-semibold"
      >
        Documentation categories
      </h2>
      <p className="text-fg-muted mt-1 text-[12.5px]">
        Choose the application shapes this project documents. Their category
        defaults compose into one project-owned set.
      </p>
      <fieldset className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="sr-only">Documentation archetypes</legend>
        {DOCS_ARCHETYPES.map((archetype) => (
          <label
            key={archetype}
            className="text-fg flex items-start gap-2 text-[12.5px]"
          >
            <input
              type="checkbox"
              checked={selected.includes(archetype)}
              onChange={(event) =>
                toggle(archetype, event.currentTarget.checked)
              }
              className="mt-0.5"
            />
            <span>{LABELS[archetype]}</span>
          </label>
        ))}
      </fieldset>
      <p className="text-fg-muted mt-3 text-[12px]">
        Categories: {uniqueGroups.length ? uniqueGroups.join(' · ') : 'none'}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <ProjectsButton type="button" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save categories'}
        </ProjectsButton>
        {message ? (
          <p role="status" className="text-fg-muted text-[12px]">
            {message}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-bad text-[12px]">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  )
}
