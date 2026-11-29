import type { RuntimeCapabilities } from '@876/projects'
import type { RuntimeFeaturesProvider } from '@876/projects/providers'

export const runtimeFeaturesLocal: RuntimeFeaturesProvider = {
  async getCapabilities(_organizationId: string): Promise<RuntimeCapabilities> {
    void _organizationId
    return {
      transcriptUpload: false,
      remoteContinue: false,
      cloudRunners: false,
      modelGuidance: false,
      traceRetentionDays: null,
    }
  },
}
