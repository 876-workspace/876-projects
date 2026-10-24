# Delivery lifecycle

Agent sessions use Executions on Runs. Root sessions create a new Issue unless the user explicitly identifies an existing one. Child sessions share the parent Run. RunTasks preserve semantic plan progress. Session liveness derives from server activity timestamps.

Git reconciliation, work authorization, delegated launch, transcript capture and runtime telemetry remain supported. Runtime telemetry does not decide agent-session liveness or satisfy verification.
