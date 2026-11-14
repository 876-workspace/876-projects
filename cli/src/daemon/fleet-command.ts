import { resolveDaemonApi, type DaemonApi } from './api.js'

export async function commandFleet(
  homeDir: string,
  out: { log(message: string): void },
  args: string[],
  resolveApi: (homeDir: string) => Promise<DaemonApi | null> = resolveDaemonApi
): Promise<number> {
  const [action, machine, ...flags] = args
  if (
    action !== 'drain' ||
    !machine ||
    machine.startsWith('-') ||
    flags.some((flag) => flag !== '--off')
  ) {
    out.log('Usage: eight76 fleet drain <machine> [--off]')
    return 1
  }
  const api = await resolveApi(homeDir)
  if (!api?.drainMachine) {
    out.log('No Projects credentials.')
    return 1
  }
  try {
    await api.drainMachine(machine, !flags.includes('--off'))
    out.log(
      `${machine}: ${flags.includes('--off') ? 'admission enabled' : 'draining; new managed launches will be refused'}.`
    )
    return 0
  } catch (error) {
    out.log(error instanceof Error ? error.message : 'Machine drain failed.')
    return 1
  }
}
