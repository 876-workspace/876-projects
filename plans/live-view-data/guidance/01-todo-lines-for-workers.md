# Todo lines for workers

Install this text word for word.

## Launch prompt, Claude Code

> Keep a todo list for this Brief in 876: at the start, call projects_session with action update and tasks, one item per step, with exactly one in_progress. Call it again with the whole list each time you finish a step. Nothing sends it for you.

## Launch prompt, other tools

The present line stays:

> Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876.

## Reminder from the hook

With a list:

> 876: your todo list was last updated {minutes} minutes ago and shows "{current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.

Without a list:

> 876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.
