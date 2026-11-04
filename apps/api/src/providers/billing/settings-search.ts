import type { ModuleCatalog } from '@876/projects/shared/core/settings/index'

/**
 * A settings search entry. Mirrors the `@876/ui` search entry shape without
 * importing UI code, so server code in both apps can build entries and pass
 * them across the RSC boundary as plain data.
 */
export type CatalogSearchEntry = {
  label: string
  href: string
  section: string
  keywords: string[]
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2)
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)]
}

/**
 * Turns a module catalog into search entries: one per module
 * (`<Label> settings` → `/settings/modules/<key>`) and one per preference
 * (its label, with hint words as keywords, at the same href). Adding a
 * preference to the catalog makes it searchable with no second index.
 *
 * Every module entry is kept, matching the hub, because the module page is
 * where a disabled module is turned on. Preferences only apply to an enabled
 * module, so they are searchable only when `enabledModuleKeys` contains it.
 */
export function catalogToSearchEntries(
  catalog: ModuleCatalog,
  enabledModuleKeys: ReadonlySet<string>
): CatalogSearchEntry[] {
  return catalog.flatMap((module) => {
    const href = `/settings/modules/${module.key}`
    const moduleEntry: CatalogSearchEntry = {
      label: `${module.label} settings`,
      href,
      section: 'Modules',
      keywords: unique([module.key, ...words(module.label)]),
    }
    if (!enabledModuleKeys.has(module.key)) return [moduleEntry]

    const preferenceEntries: CatalogSearchEntry[] = module.preferences.map(
      (preference) => ({
        label: preference.label,
        href,
        section: module.label,
        keywords: unique([
          ...preference.key.split('-'),
          ...(preference.hint ? words(preference.hint) : []),
        ]),
      })
    )
    return [moduleEntry, ...preferenceEntries]
  })
}
