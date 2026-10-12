export interface NativePresenceState {
  sessionId: string | null
  activeTasks: Set<string>
  ended: boolean
}
