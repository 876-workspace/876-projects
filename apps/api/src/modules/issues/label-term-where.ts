/**
 * Prisma condition on an IssueLabel for one label term (a `lbl_` id or a
 * case-insensitive name). A label group term matches any of its children.
 */
export function issueLabelTermWhere(term: string) {
  return term.startsWith('lbl_')
    ? { OR: [{ labelId: term }, { label: { parentId: term } }] }
    : {
        OR: [
          { label: { name: { equals: term, mode: 'insensitive' as const } } },
          {
            label: {
              parent: { name: { equals: term, mode: 'insensitive' as const } },
            },
          },
        ],
      }
}
