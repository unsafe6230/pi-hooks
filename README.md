# pi-hooks

A collection of extensions for [`pi-coding-agent`](https://www.npmjs.com/package/@earendil-works/pi-coding-agent).

This repository is a fork of [`prateekmedia/pi-hooks`](https://github.com/prateekmedia/pi-hooks), maintained at [`mrrizkin/pi-hooks`](https://github.com/mrrizkin/pi-hooks).

- **Fork:** https://github.com/mrrizkin/pi-hooks
- **Upstream:** https://github.com/prateekmedia/pi-hooks

## Quick Setup

Install this fork from GitHub:
```bash
# Remove the upstream/npm package first if it is already installed.
pi remove npm:pi-hooks
pi install git:github.com/mrrizkin/pi-hooks
pi config  # enable/disable extensions
```

Dependencies are installed automatically during `pi install`.

To pull updates from this fork later:
```bash
pi update git:github.com/mrrizkin/pi-hooks
```

For local development, install the checkout directly instead:
```bash
pi remove npm:pi-hooks
pi install /absolute/path/to/pi-hooks
```

## Included Extensions

### `dcp/`

Dynamic context pruning — vendored from [`@pi-vault/pi-dcp`](https://github.com/pi-vault/pi-dcp) (MIT).

- Incrementally prunes stale tool output and compresses older conversation context
- Reports what changed and nudges the model to compress before the context window fills
- Configured via `dcp.jsonc` (see `dcp/README.md` and `dcp/dcp.schema.json`)

### `permission/`

Layered permission control with four permission levels:

| Level   | Description           | What's allowed                                      |
|---------|-----------------------|-----------------------------------------------------|
| Minimal | Read-only mode        | Only read commands (ls, cat, git status, etc.)      |
| Low     | File edits            | + write/edit files                                  |
| Medium  | Dev commands          | + npm, git, make, cargo, etc.                       |
| High    | Full access           | Everything (dangerous commands still prompt)        |

On first run you pick a level; it's saved globally. Use `/permission` to change levels and `/permission-mode` to switch between ask/block prompts.

<img src="assets/permission-screenshot.png" alt="Permission Extension" width="500">

### `ralph-loop/`

Looped subagent execution via the `ralph_loop` tool.

<img src="assets/ralph-loop.png" alt="Ralph Loop Extension" width="500">

- Runs single or chain subagent tasks while a condition exits successfully and prints `true`
- Takes a prompt and exit condition (exit condition optional)
- Can supply max iterations and minimum delay between each
- Optionally supply model and thinking
- Supports `conditionCommand`, bounded `maxIterations` (default 10, maximum 100), `conditionTimeoutMs`, and `sleepMs` controls
- Interactive steering/follow-up + pause/resume/stop commands in UI mode
- `/ralph-view` opens a selectable, internally scrollable history overlay (starts at the bottom, auto-scrolls active runs, thinking hidden, output modes collapsed/simple/full)
- Ralph viewer overlay defaults to 90% width and height; customize with `RALPH_VIEW_WIDTH_PERCENT` and `RALPH_VIEW_HEIGHT_PERCENT`
- Can optionally stop early after three consecutive `RALPH_DONE` completion signals with `stopOnCompletion: true`
- Preserves the original task while optionally carrying a structured handoff and full artifact between iterations
- Defaults to the `worker` agent and the last user prompt when omitted
- No npm install required

Example prompt: "Use ralph loop to check the current time five times, sleeping 1s between iterations."

#### `/ralph-impl`

Prompt template that turns the parent agent into an orchestrator, reviewer, and steerer for Ralph loops. It revises the plan, decomposes it into small parallelizable tasks, runs them with default model/thinking and explicit completion confirmation (`stopOnCompletion` + `completionConfirmations`), isolates conflicting parallel work with git worktrees, and keeps reviewing and re-dispatching loops until every task is verified complete.

```text
/ralph-impl <additional instructions>
```

### `repeat/`

Repeat past tool calls (bash/edit/write) from the current branch.

- `/repeat` shows a picker of recent bash/edit/write tool calls with type-to-search filtering
- Bash entries load as `!command` in the editor for tweak + run
- Write entries open a temp editor (if `$EDITOR` is set) and apply only when you save
- Edit entries can repeat the edit (may fail) or open `$EDITOR` at the first changed line; repeat uses a temp editor and applies on save

### `tidy/`

Minimal tool-call and thinking folding while keeping pi's own rendering for everything else
(colors, syntax highlighting, spacing, user messages, and replies).

- Tool calls between two assistant text blocks fold into one summary line; click it for one
  compact row per call, then click a row to see pi's own output underneath
- Thinking runs in tool-calling steps fold into the same group summary; opening the group shows
  a clickable `thinking` row per run that expands in place
- No custom icons, frames, rails, syntax highlighting, or extra spacing
- Disable or remove `npm:pi-tidy` when using this extension so the two do not load together

### `token-rate/`

Shows the average output tokens per second (TPS) in the footer status line.

<img src="assets/token-rate-screenshot.png" alt="Token Rate Extension" width="500">

## Usage

1. Install this fork and enable extensions:
   ```bash
   pi install git:github.com/mrrizkin/pi-hooks
   pi config
   ```

2. See inline comments in each extension for configuration options.

When switching from the upstream/npm package, remove `npm:pi-hooks` first and install this fork so both packages are not loaded at the same time.

## Security notes

These extensions are conveniences, not a security boundary:

- **`permission`** classifies shell commands heuristically (including pipelines,
  substitutions, and shell tricks) but it is **not a sandbox**. Aliases, wrapper
  scripts, and commands it has never seen can still slip through. Use containers
  or OS-level sandboxing when you need a real boundary.
- **`ralph-loop`** spawns `pi` subprocesses with the permissions of the current
  user. A loop condition command is executed through the shell.

## Testing

From the repository root:

```bash
pnpm install
pnpm typecheck     # includes tests
pnpm lint
pnpm format:check  # biome format
pnpm check:sync
pnpm test
pnpm smoke-import
pnpm validate      # all of the above
```

The repo is a pnpm workspace: one lockfile and one shared `node_modules` (deps are hard-linked from pnpm's global store, so the 6 sub-packages no longer each download their own copy of `typescript`, `esbuild`, `@earendil-works/*`, etc.). CI installs with `pnpm install --frozen-lockfile`.

`pnpm test` runs dcp, permission, Ralph-loop lifecycle, repeat, and token-rate tests.

`pnpm check:sync` guards invariants that are easy to break in this two-target
repo (git install + standalone npm packages): root runtime dependencies must
match each package's dependencies, the generated `ui.ts` copies must stay
byte-identical to `shared/ui.ts`, and every package must have a real test
script wired into the root `test` script.

The interactive UI helper lives in `shared/ui.ts`. It is copied into
`permission/` and `repeat/` so each npm package stays self-contained. After
editing it, run:

```bash
pnpm sync:ui
```

Formatting rules live in `biome.json` (2 spaces, tabs for `repeat/` and
`ralph-loop/`, 100 columns). Generated `ui.ts` copies are excluded from the
formatter and validated by `pnpm check:sync` instead.

## License

MIT
