import type { WorkContext } from '@876/projects/contracts'

type WorkContextResult = {
  data?: WorkContext | null
  error?: { message: string } | null
}

/** The slice of the Projects client this loader needs. */
export type PhasesClient = {
  delivery: {
    workContext: {
      get(
        orgId: string,
        scope: { planId: string }
      ): Promise<WorkContextResult> | WorkContextResult
    }
  }
}

export type PhasesLoadResult =
  { ok: true; context: WorkContext } | { ok: false; message: string }

/** Loads the read-only phase view of a Plan; never throws. */
export async function loadPlanPhases(
  client: PhasesClient,
  orgId: string,
  planId: string
): Promise<PhasesLoadResult> {
  try {
    const result = await client.delivery.workContext.get(orgId, { planId })
    if (result.error || !result.data)
      return {
        ok: false,
        message: result.error?.message ?? 'The phases could not be loaded.',
      }
    return { ok: true, context: result.data }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : 'The phases could not be loaded.',
    }
  }
}
