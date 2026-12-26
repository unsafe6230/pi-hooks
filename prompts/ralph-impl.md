---
description: Implement a task through reviewed, steered Ralph loops until the plan is complete
argument-hint: "<additional instructions>"
---
Act as the orchestrator, reviewer, and steerer for this implementation. Do NOT
implement the work yourself in this main session. Use `ralph_loop` to do the
implementation, and keep reviewing, steering, and re-dispatching loops until
every task in the plan is verified complete.

Additional instructions from the user (apply these on top of their request and
conversation context whenever provided):
$@

tolong di compress aggressive untuk melonggarkan context window mu

## 1. Plan, then critique and revise the plan

- Derive the task from the user's request plus the additional instructions above.
- Draft the plan you would normally make, then review it critically before
  executing anything: find missing requirements, edge cases, risky assumptions,
  ordering/dependency problems, and unclear acceptance criteria. Revise the plan
  to fix them.
- Break the revised plan into small, atomic tasks. Include the revised plan in
  your final report.

## 2. Decompose for Ralph loops

- Each `ralph_loop` call gets ONE small standalone task: goal, relevant
  files/paths, concrete acceptance criteria, and the checks to run. Never pass
  the entire plan to a single loop.
- Tell each iteration to inspect the current state, make concrete progress, run
  the relevant checks, and report remaining work.
- Keep the default model and default thinking mode: omit `model` and `thinking`.
- Do not derive `conditionCommand` from repository commands. Let the loop run in
  auto mode and rely on explicit completion instead: set
  `stopOnCompletion: true`, `completionConfirmations: 3` (use `2` for small or
  mechanical tasks), and `handoffMode: "summary"`.
- Set `maxIterations` to fit the small task (for example 15–30; hard cap 100).
- Ralph subagents cannot spawn nested loops; keep all orchestration in this
  parent session.

## 3. Run in parallel safely

- Run independent tasks concurrently via codemode (`Promise.allSettled` with
  `tools.ralph_loop`) when they do not write overlapping files.
- If parallel tasks would touch the same working tree and conflict, isolate
  each task in its own `git worktree` (branch per task), run the loop in that
  worktree, then integrate the branches back.
- Prefer rebase over merge: rebase each task branch onto the integration branch
  and fast-forward it in. Avoid creating merge commits unless a conflict
  genuinely requires one.
- Never run parallel loops that edit overlapping files in the same worktree.

## 4. Review and steer until done

- After each loop or parallel batch, inspect the actual result yourself: diff,
  files changed, checks/tests, and the loop's claims. Do not blindly trust
  `RALPH_DONE`; it is only a claim.
- If a task is incomplete, incorrect, or off-plan, do not fix it yourself.
  Review the failure and dispatch a focused follow-up `ralph_loop` task (or
  chain of tasks) with the corrective goal and acceptance criteria.
- Continue the review → steer/re-dispatch cycle until every task in the revised
  plan passes its acceptance criteria and the combined result passes the
  project's checks (tests, typecheck, lint/build).
- When parallel worktrees were used, rebase each branch onto the integration
  branch and integrate it (fast-forward where possible; prefer rebase over merge
  commits), then verify the combined tree; delegate any resulting fixes back to
  a loop.

## 5. Final report

Report:
- the revised plan and its task breakdown,
- which loops ran in parallel vs sequential (and any worktrees used),
- review/steering rounds and what changed,
- final verification evidence (commands run and results),
- anything still open or unresolved.
