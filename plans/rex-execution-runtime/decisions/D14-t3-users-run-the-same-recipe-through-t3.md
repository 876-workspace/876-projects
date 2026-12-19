# Recipes through Rex, T3 or a shell

## Decision

A machine declares its runtime: `rex`, `t3` or `none`. The same recipe is executed by Rex (`rex run`), by T3 (the existing T3 start path, which owns credentials), or printed for the orchestrator to run in a shell. Our machines use Rex. T3 stays supported for other installations; no new T3 work is planned in this Goal.
