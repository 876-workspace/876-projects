/**
 * Pure `?view=` resolution, kept out of `./components/list-view-switcher.tsx`
 * (a `'use client'` module) so server components can call it directly. Every
 * export of a client module is a client reference at the framework boundary
 * — even a plain function — so a server page importing `resolveListView`
 * from the client file throws at runtime. Import from here in server code;
 * the client switcher component re-exports the same values for convenience.
 */
export type ListView = 'table' | 'list' | 'cards' | 'grid'

export const ALL_LIST_VIEWS: readonly ListView[] = ['table', 'list', 'cards']

/** Resolve a `?view=` value into a supported {@link ListView}, defaulting to the first option (`'table'` by default). */
export function resolveListView(
  value: string | undefined,
  options: readonly ListView[] = ALL_LIST_VIEWS
): ListView {
  return value && (options as readonly string[]).includes(value)
    ? (value as ListView)
    : (options[0] ?? 'table')
}
