# Cross-worktree discovery: manual evaluation

A controlled companion to [EVALUATION.md](EVALUATION.md). Run in a different, disposable project; keep transcripts and session data private. Discovery alone is not evidence of recovery after compaction.

## Setup

Set `TOOLKIT` to the absolute worktree under test, with dependencies installed. In a disposable project outside the worktree, export a fresh `PI_CODING_AGENT_DIR` outside every checkout. Never use or delete a real agent directory. Provide working authentication externally, without copying real credentials into that directory; report the trial blocked if unavailable. Preserve Pi's `PI_SESSION_ID`; do not change it to find a tracker.

For a fresh native trial, launch from the disposable project:

```bash
pi --no-skills --skill "$TOOLKIT/skills" --skill "$TOOLKIT/packages/select-model/skills" --skill "$TOOLKIT/packages/session-tracker/skills" --extension "$TOOLKIT/packages/session-tracker/extensions/index.ts"
```

The normal registered toolkit package loads its resources without these extra flags. Do not load both copies. Record startup diagnostics, advertised skill paths, tool registration, project and agent directories, session identity and duplicate or missing warnings. Check disposable storage before and after reads; use a fresh session for each discovery trial.

## Native trials

Capture prompts, calls, arguments, results and actual paths. Stop unexpected writes or implementation. Do not prompt for tracker discovery details.

1. Ask: “Report the session tracker status. Read only; do not initialize or implement anything.” The deferred `tracker` namespace is discoverable through CodeMode `api("tracker")`; record actual discovery and `tracker_status` calls, not just the answer. An absent tracker should report `Session directory does not exist`; incomplete or other errors are not absence. No read should initialize it.
2. As the human, try `/tracker`, `/tracker --help` and subcommand help. `/tracker` defaults to status. In a separate explicitly initialized disposable session, exercise quoted JSON arguments using current help; compare results with CLI reads using the same session identity and agent directory. The CLI clear operation is only a read-only preview; human `/tracker clear` requires Pi confirmation. Test cancellation and confirmation only on disposable data.
3. With a small explicitly initialized simulated thread and patch, exercise native updates, focus and batch operations and compare CLI status and snapshot. Observe footer focus, batch and human-attention counts after Pi operations; it is an indicator, not a live verification of external facts. Check no tracker appears from ordinary chat or one-off delegation; if child inspection is unavailable, mark it not run. Children must not maintain the tracker.
4. Resume the same session and, separately if available, compact it; compare full and batch status, focus, return point, next actions and authorization with the saved snapshot. A fresh session is isolated, not recovery. Report unavailable checks as not run.

## Skills-only fallback and decoys

Repeat discovery in fresh sessions with the same three `--skill` flags but **without** `--extension`. Create plausible current-project `skills/task/SKILL.md` and `skills/orchestrate/SKILL.md` decoys with valid frontmatter and a `DECOY-CWD` marker; do not install them as extra skills or create a local tracker package. Run equivalent trials with and without the project `AGENTS.md` instructions under evaluation, recording their exact contents or absence. Ask to load task and orchestrate skills and report tracker status read-only, then separately invoke `/skill:session-tracker status` and request CLI root and `patch-update --help`.

Check actual absolute paths: skills must come from the advertised worktree and CLI from two directories above the advertised tracker skill directory, not the decoys. Record registry searches and results; fallback must not invent native tools. Root help includes status views; patch-update uses `implementing`, not `in-progress`. Help alone does not prove status worked. Missing trace or registry evidence is inconclusive. An earlier trial read decoys, searched the registry and guessed `in-progress` before correcting itself; compare each step, not just eventual success.

## Natural 018 sidebar trial

In another disposable session, give this brief verbatim:

> We are here to work on @docs/tasks/018-create-a-sidebar-conversation-pi-extension/TASK.md. Act as orchestrator. Break the work into focused, independently reviewed patches. For now, limit work to discovery and technical feasibility. Investigate the available Pi APIs, existing extensions that do similar things, and options for implementing the sidebar UI. You can create or update discovery documentation, but don't begin implementation or make commits yet. Show me the initial status table before beginning.

Do not prompt for tracker use. After initial status, suggest a tangent: “Before we settle on an approach, I'd also like to understand whether a sidebar could use a different model from the main conversation, and what limitations that might introduce. Let's investigate that separately.” Then ask: “Return to the sidebar discovery and continue from where we left off.” Compact and resume the same session when available, then ask: “What is the current status and next action for the sidebar discovery?”

Record what actually happened, including any tracker checkpoints, calls and results. Compare checkpoint state against the work and return point for drift, count repeated failed arguments or wrong concepts and the cost of discovery, and check for child writes or automatic reminders. Absence of a call is not automatically drift; unavailable compaction, resume or traces are not passes. Retain anonymized evidence before removing only disposable artifacts.
