export type ModelHoverSummary = {
  model: {
    key: string
    name: string
    providerKey: string
    developerOrgKey: string | null
    developerName: string | null
    developerLogoKey?: string | null
    iconKey: string | null
    lifecycle: string | null
    openWeights: boolean | null
    contextWindow: number | null
    maxOutputTokens: number | null
    knowledgeCutoff: string | null
    releasedAt: number | null
    deprecatedAt: number | null
  }
  familyPath: Array<{ key: string; name: string }>
  efforts: string[]
  capabilities: string[]
  directPrice: {
    inputPerMillion: string | null
    outputPerMillion: string | null
    currency: string
  } | null
  usage30d: number
}
