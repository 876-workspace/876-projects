'use client'

import type {
  CustomModule,
  CustomModuleField,
  CustomModuleStatus,
  Layout,
} from '@876/projects/contracts'
import { useState } from 'react'

import { CustomDetailLayoutEditor } from './custom-detail-layout-editor.js'
import { CustomModuleAccessForm } from './custom-module-access-form.js'
import { CustomModuleFieldsManager } from './custom-module-fields-manager.js'
import { CustomModuleLayoutSection } from './custom-module-layout-section.js'
import { CustomModuleStatusesForm } from './custom-module-statuses-form.js'

const TABS = [
  { key: 'fields', label: 'Fields' },
  { key: 'statuses', label: 'Statuses' },
  { key: 'layout', label: 'Form layout' },
  { key: 'detail', label: 'Detail layout' },
  { key: 'access', label: 'Access' },
] as const

type TabKey = (typeof TABS)[number]['key']

export function CustomModuleDetailTabs({
  module,
  fields,
  statuses,
  layout,
  availableFields,
}: {
  module: CustomModule
  fields: readonly CustomModuleField[]
  statuses: readonly CustomModuleStatus[]
  layout: Layout | null
  availableFields: { fieldKey: string; label: string }[]
}) {
  const [tab, setTab] = useState<TabKey>('fields')

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label="Custom module settings"
        className="border-line -mb-px flex gap-1 overflow-x-auto overscroll-x-contain border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((entry) => (
          <button
            key={entry.key}
            role="tab"
            aria-selected={tab === entry.key}
            type="button"
            onClick={() => setTab(entry.key)}
            className={
              tab === entry.key
                ? 'focus-visible:outline-info border-fg text-fg text-small -mb-px inline-flex shrink-0 cursor-pointer items-center border-b-2 px-3 py-2.5 font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1'
                : 'text-fg-muted hover:text-fg focus-visible:outline-info text-small -mb-px inline-flex shrink-0 cursor-pointer items-center border-b-2 border-transparent px-3 py-2.5 font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1'
            }
          >
            {entry.label}
          </button>
        ))}
      </div>
      {tab === 'fields' ? (
        <section aria-label="Fields">
          <CustomModuleFieldsManager moduleId={module.id} initial={fields} />
        </section>
      ) : null}
      {tab === 'statuses' ? (
        <section aria-label="Statuses">
          <CustomModuleStatusesForm moduleId={module.id} initial={statuses} />
        </section>
      ) : null}
      {tab === 'layout' ? (
        <section aria-label="Layout">
          <CustomModuleLayoutSection
            moduleKey={module.key}
            pluralName={module.pluralName}
            layout={layout}
            availableFields={availableFields}
          />
        </section>
      ) : null}
      {tab === 'detail' ? (
        <section aria-label="Detail layout">
          <CustomDetailLayoutEditor module={module} fields={fields} />
        </section>
      ) : null}
      {tab === 'access' ? (
        <section aria-label="Access">
          <CustomModuleAccessForm module={module} />
        </section>
      ) : null}
    </div>
  )
}
