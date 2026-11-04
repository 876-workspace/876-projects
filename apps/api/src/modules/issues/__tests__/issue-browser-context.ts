export type IssueBrowserContext = {
  apiUrl: string
  organizationId: string
  projectId: string
  states: Array<{
    id: string
    key: string
    name: string
    category: string
    isDefault: boolean
  }>
}
