# Defects noticed

All were read in the code, none was run. Line numbers are after this phase.

1. `src/features/agents/presence/row-status.ts:194`: an ended agent without a usable name becomes
   `quiet` whatever happened to it. A failed or stopped one is then counted by
   `quietDisclosureLabel` (`row-status.ts:508`) as a failed launch, is not in the header count of
   agents that need attention, and folds its plan step. It should keep the group of its state.
   Who notices: the owner, who does not see that the agent needs a person. Not confirmed: whether
   the adapter can hand an ended row without a name to the view; a session with an empty title
   through `toPresenceExecution` would settle it.
2. `src/features/agents/presence/row-status.ts:259`: a handed-off agent reads "Stopped: taken over"
   but is counted as done in the header and folds with the finished ones. The header should count
   what the row says. Who notices: the owner reading the card header. Sure of the behaviour; whether
   "done" is intended for a handoff is not settled by a Decision that I read.
3. `src/features/agents/presence/row-status.ts:299`: an agent with outcome `failed` and reason
   `canceled` (also derived from the end class `killed`) is `quiet` and leaves the view, although it
   failed. Design point 1 of this Brief asks failed agents to need attention. Who notices: the owner,
   when a worker is killed from outside. Sure of the behaviour; not confirmed that the server stores
   `failed` together with a kill.
