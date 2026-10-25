export type SchemaModel = {
  name: string
  table: string
  fields: { name: string; column: string; type: string }[]
  relations: { target: string; fields: string[]; references: string[] }[]
}
export function parseSchemaModels(sources: readonly string[]): SchemaModel[] {
  return sources.flatMap((source) =>
    [...source.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map((match) => {
      const [, name, body] = match
      return {
        name,
        table: body.match(/@@map\("([^"]+)"\)/)?.[1] ?? name,
        fields: [
          ...body.matchAll(
            /^\s*(\w+)\s+(String|BigInt|Int|Boolean|Json)\??[^\n]*/gm
          ),
        ].map((field) => ({
          name: field[1],
          type: field[2],
          column: field[0].match(/@map\("([^"]+)"\)/)?.[1] ?? field[1],
        })),
        relations: [
          ...body.matchAll(
            /^\s*\w+\s+(\w+)\??\s+@relation\([^\n]*fields:\s*\[([^\]]+)\],\s*references:\s*\[([^\]]+)\]/gm
          ),
        ].map((relation) => ({
          target: relation[1],
          fields: relation[2].split(',').map((s) => s.trim()),
          references: relation[3].split(',').map((s) => s.trim()),
        })),
      }
    })
  )
}
// Include ambiguous actors for manual classification; do not convert execution/structural IDs.
export function isIdentityField(name: string): boolean {
  return (
    (/(?:UserId|MembershipId)$/.test(name) &&
      !/^(teamMembershipId)$/.test(name)) ||
    [
      'userId',
      'membershipId',
      'createdBy',
      'ownerId',
      'actorId',
      'authorId',
      'grantedById',
      'createdById',
      'assignedBy',
    ].includes(name)
  )
}
export const quoteSqlIdentifier = (value: string) =>
  `"${value.replaceAll('"', '""')}"`

/** Find an FK path to Tenant; never substitute an unscoped organization-wide scan. */
export function tenantScope(
  model: SchemaModel,
  models: readonly SchemaModel[]
): { joins: string; where: string } | null {
  const byName = new Map(models.map((m) => [m.name, m]))
  const queue = [
    {
      model,
      chain: [] as {
        from: SchemaModel
        to: SchemaModel
        relation: SchemaModel['relations'][number]
      }[],
    },
  ]
  const seen = new Set<string>()
  while (queue.length) {
    const current = queue.shift()!
    if (seen.has(current.model.name)) continue
    seen.add(current.model.name)
    const tenantField = current.model.fields.find((f) => f.name === 'tenantId')
    if (tenantField || current.model.name === 'Tenant') {
      const joins = current.chain
        .map(
          (step, i) =>
            `JOIN ${quoteSqlIdentifier(step.to.table)} s${i + 1} ON ${step.relation.fields.map((f, j) => `s${i}.${quoteSqlIdentifier(step.from.fields.find((v) => v.name === f)!.column)} = s${i + 1}.${quoteSqlIdentifier(step.to.fields.find((v) => v.name === step.relation.references[j])!.column)}`).join(' AND ')}`
        )
        .join(' ')
      return {
        joins,
        where: `s${current.chain.length}.${quoteSqlIdentifier(tenantField?.column ?? 'id')} = $1`,
      }
    }
    for (const relation of current.model.relations) {
      const target = byName.get(relation.target)
      if (target && !seen.has(target.name))
        queue.push({
          model: target,
          chain: [
            ...current.chain,
            { from: current.model, to: target, relation },
          ],
        })
    }
  }
  return null
}
