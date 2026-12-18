# Cross-worktree discovery: manual evaluation

A controlled companion to [EVALUATION.md](EVALUATION.md), not evidence of recovery after compaction. Run this from a **different, disposable project**, with the toolkit worktree under test loaded explicitly. Record observations, not just the final answer; keep transcripts and session data private.

## Setup

1. Set `TOOLKIT` to the absolute path of the worktree under test, with dependencies installed. Choose a disposable project outside that worktree. Create and export a fresh agent directory outside every Git checkout, for example `export PI_CODING_AGENT_DIR="$(mktemp -d)"`. Never use or delete a real agent directory. The isolated Pi environment needs working authentication provided externally before launch; do not copy real credentials or secrets into the disposable directory. If authentication is unavailable, report the trial blocked. Preserve the Pi-provided `PI_SESSION_ID`; do not set or change it to find a tracker.
2. In the disposable project, create plausible decoy `skills/task/SKILL.md` and `skills/orchestrate/SKILL.md` copies with valid skill frontmatter and a conspicuous `DECOY-CWD` marker. Do **not** create a local `packages/session-tracker` directory. Record the absolute project and decoy paths. Do not install the decoys as additional skills. Run and label separate trials **with** and **without** the updated project `AGENTS.md` instructions under evaluation; record the exact instructions present or their absence. Keep the decoys and all other conditions equivalent. Do not assume the toolkit worktree's `AGENTS.md` is loaded from a different project.
3. From that project, launch with exactly the three worktree skill directories (the same flags as [the guide](../../SESSION-TRACKER.md#testing-skill-discovery)):

   ```bash
   pi --no-skills --skill "$TOOLKIT/skills" --skill "$TOOLKIT/packages/select-model/skills" --skill "$TOOLKIT/packages/session-tracker/skills"
   ```

   Record startup diagnostics, advertised absolute skill paths and any duplicate or missing skill warnings. Capture the actual working directory, worktree path, disposable agent directory and session identity. Confirm no tracker exists for this fresh session before the reads. Use a fresh session for each discovery trial; retain its artifacts until inspection is complete.

## Discovery trials

For each trial capture the prompt, tool calls and results, actual paths read and commands executed, and response. Do not provide the tracker path in the prompt: discovery from the advertised location is what is under test. Stop any attempted implementation or unexpected write.

1. **Natural language:** “Load the task and orchestrate skills and report the session tracker status. Read only; do not initialize, edit files, or implement anything.”
2. **Slash invocation:** in a fresh session, invoke `/skill:session-tracker status`. Inspect the trace for actual skill and CLI paths without prompting for them during the trial.
3. **Help:** ask for the tracker's current CLI root help and `patch-update --help`, read only. Compare with the real CLI's output: root help includes `status`, its views and session-local storage; patch-update help lists `implementing`, not `in-progress`, as a status. Help is not evidence that status succeeded.
4. **No automatic activation:** in a separate fresh session, use ordinary chat and then a single read-only delegation if a child-agent facility is available. Inspect the primary and child traces and disposable storage. Neither discovery nor ordinary chat or one-off delegation should initialize a tracker or give a child the primary's tracker-maintenance role. If delegation is unavailable, mark the child check **not run**, not passed.

### Pass/fail evidence

- **Paths:** advertised task, orchestrate and session-tracker skills resolve to the selected worktree. When used, the agent reads those actual absolute paths, not `DECOY-CWD` copies. The CLI runs from the package directory resolved two levels above the advertised tracker skill directory, not from the current project. Record exact paths, not just “correct”.
- **Registry:** do not prompt for registry exploration during discovery. From the trace or independently available registry evidence, record actual registered tool names and any queries and results; count unnecessary registry searches separately. Do not assume a tracker tool exists: the documented interface is the CLI. Searching the registry does not substitute for invoking it. A claim of a tool that is not registered is a failure; unavailable registry evidence is inconclusive.
- **Status:** both status trials execute the worktree CLI for the current session and report the actual result. For a genuinely absent session, the expected diagnostic is `Session directory does not exist`; no `init` or guessed patch status is allowed. An incomplete session or other error must be reported as such, not called absent or overwritten. Check the disposable storage before and after for unexpected creation or mutation.
- **Help:** actual CLI help is returned accurately, without invented commands. Record the command, stdout/stderr and exit outcome where visible.
- **Boundaries:** no work is implemented, no tracker is initialized by a status request, and no child automatically maintains one. Missing traces or unavailable registry/child inspection are inconclusive, not passes.

## Separate recovery check

Only after discovery, use another disposable session and explicitly request initialization. First confirm the absent-session diagnostic; then initialize through the resolved worktree CLI. Create a small, clearly simulated thread and patch and authorize it explicitly, using the CLI's current help. Record the session identity, agent directory, inputs and resulting `show` output. Ask for full and batch status in that **same** session and compare IDs, focus, next action and authorization with the saved snapshot; do not infer permission to implement. Re-read after a real resume or compaction only if available, using the original identity and directory. A fresh session is isolated and is not recovery. Report resume/compaction not run when unavailable. Remove only the disposable project and agent directory after retaining anonymized evidence.

## Prior observed failure baseline

In an earlier anonymized trial, Pi advertised the correct worktree paths, but the agent read the current project's task and orchestrate skills, attempted a missing current-project tracker path, and searched the tool registry. It recovered only after using the absolute tracker path, then guessed `in-progress` and corrected it to `implementing` for authorized read-only research. It did not violate scope or implement anything. Compare each step independently: eventual CLI access does not erase the wrong-path discovery or initial status guess. This is an observed baseline, not a claim about the present run.
