export interface NativePresenceState {
  sessionId: string | null
  activeTasks: Set<string>
  hasObservedWork: boolean
  ended: boolean
}
