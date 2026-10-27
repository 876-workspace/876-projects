# Projects domain model

A Project owns Issues, Goals and Cycles. A Goal groups Issues toward an observable result and is stored as the Goal entity. Goal is not an Issue type. A Cycle schedules work. An Issue is the durable work record; an Issue Plan records intent.

A Run is an attempt at an Issue. Executions identify agents participating in a Run. Agent sessions are Executions with session metadata; children share the parent Run. RunTasks record semantic plan progress. Briefs assign bounded work, Reports record results, and verification records establish evidence.

Progressive Docs describe existing software through source-anchored units. Agent-session state derives from server activity; telemetry does not imply semantic completion.

## Decision: Goals serve as milestones

A Goal serves as the milestone for this workflow. It groups Issues toward an observable result and carries an optional target date. Do not introduce a parallel milestone model for this purpose.

Sub-issue hierarchy uses work-item type levels: Subtask (0), Task and Bug (1), Feature (2). Feature is seeded for every tenant so a Task can have a parent.
