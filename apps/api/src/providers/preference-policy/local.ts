import type { PreferencePolicyProvider } from '@876/projects/providers'

export const preferencePolicyLocal: PreferencePolicyProvider = {
  async profileFor(_organizationId: string): Promise<string> {
    void _organizationId
    return 'standard'
  },
  async locks(
    _organizationId: string
  ): Promise<{ key: string; value: unknown }[]> {
    void _organizationId
    return []
  },
}
