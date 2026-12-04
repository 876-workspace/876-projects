import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** What the daemon remembers about accounts between runs; holds no secrets. */
export type AccountState = {
  /** True while names this machine sent may still be stored on the server. */
  namesSent: boolean
  /** Random Codex account references keyed by resolved config directory. */
  codexRefs: Record<string, string>
}

const CODEX_REF_RE = /^codexref_[0-9a-f]{16}$/

export function accountStatePath(homeDir: string): string {
  return join(homeDir, '.876', 'account-state.json')
}

export async function readAccountState(homeDir: string): Promise<AccountState> {
  try {
    const raw = JSON.parse(await readFile(accountStatePath(homeDir), 'utf8'))
    const codexRefs: Record<string, string> = {}
    for (const [dir, ref] of Object.entries(raw?.codexRefs ?? {}))
      if (typeof ref === 'string' && CODEX_REF_RE.test(ref))
        codexRefs[dir] = ref
    return { namesSent: raw?.namesSent === true, codexRefs }
  } catch {
    return { namesSent: false, codexRefs: {} }
  }
}

export async function writeAccountState(
  homeDir: string,
  state: AccountState
): Promise<void> {
  const file = accountStatePath(homeDir)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify(state), { mode: 0o600 })
  await rename(tmp, file)
  await chmod(file, 0o600)
}

/** The stable reference for a Codex config directory, created on first sight. */
export async function codexAccountReference(
  homeDir: string,
  resolvedDir: string
): Promise<string> {
  const state = await readAccountState(homeDir)
  const existing = state.codexRefs[resolvedDir]
  if (existing) return existing
  const ref = `codexref_${randomBytes(8).toString('hex')}`
  await writeAccountState(homeDir, {
    ...state,
    codexRefs: { ...state.codexRefs, [resolvedDir]: ref },
  })
  return ref
}

export async function setNamesSent(
  homeDir: string,
  namesSent: boolean
): Promise<void> {
  const state = await readAccountState(homeDir)
  if (state.namesSent === namesSent) return
  await writeAccountState(homeDir, { ...state, namesSent })
}
