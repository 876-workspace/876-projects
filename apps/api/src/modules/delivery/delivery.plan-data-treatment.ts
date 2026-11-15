// How a provider plan treats the inputs sent to it. Execution rules read this
// through one narrow interface so the plan catalog can supply defaults without
// the rules knowing how plans are stored.
import type { DataTreatment } from './delivery.execution-policy.js'

export interface PlanDataTreatmentSource {
  /**
   * Whether the plan trains on inputs by default. `null` when the plan is not
   * recorded or does not say; an Account's own flag always overrides it.
   */
  trainsOnInputsByDefault(
    tenantId: string,
    planId: string
  ): Promise<boolean | null>
}

/** Used until plan records exist: every plan's default is unknown. */
export const noPlanDataTreatment: PlanDataTreatmentSource = {
  trainsOnInputsByDefault: async () => null,
}

type TreatedAccount = {
  planId: string | null
  trainsOnInputs: boolean | null
  zeroRetention: boolean | null
}

/** An Account's own flags win over its plan; what neither states stays `null`. */
export async function resolveAccountTreatment(
  tenantId: string,
  account: TreatedAccount | null,
  source: PlanDataTreatmentSource
): Promise<DataTreatment> {
  if (!account) return { trainsOnInputs: null, zeroRetention: null }
  const trainsOnInputs =
    account.trainsOnInputs ??
    (account.planId
      ? await source.trainsOnInputsByDefault(tenantId, account.planId)
      : null)
  return { trainsOnInputs, zeroRetention: account.zeroRetention }
}
