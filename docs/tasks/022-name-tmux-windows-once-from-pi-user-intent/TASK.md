---
id: "022"
title: "Name tmux windows once from Pi user intent"
slug: "name-tmux-windows-once-from-pi-user-intent"
type: "feature"
status: "completed"
estimate: null
milestone: null
created: "2026-12-20"
updated: "2026-12-20"
scope: "pi-tmux-name"
---

# Name tmux windows once from Pi user intent

## Summary

Build a Pi extension that names a generic tmux window once the user's goal is
clear. The name should help someone scanning several windows pick the right
one. The main agent should never have to participate.

For example, “Please reset the local database, pull down a clone from staging
and run all of the scripts” should yield `reset-db`. “Can you help me with
something?” should leave the window alone until the user gives more context.

## Requirements

- [x] Only consider interactive Pi sessions in tmux windows with a known
      generic name such as `node` or `pi`. Skip custom names, headless runs,
      and subagents before making any model request.
- [x] Use a configurable inexpensive model through Pi's model registry in
      the background. Do not block the main request, change its prompt or
      tools, add transcript entries, or show notifications or status updates.
- [x] Send only bounded user input needed to infer intent, not the agent's
      transcript or tool output. Document model selection and what text goes
      to the naming provider. Never silently fall back to an expensive model.
- [x] Prefer one to three short lowercase kebab-case words describing the
      primary goal. Omit incidental steps. Validate the format and length
      before passing the name to tmux as an argument, never as shell code.
- [x] If intent is unclear, wait for more user input. Allow at most one
      outstanding request and three attempts per session. No polling.
- [x] Target the original window via `TMUX_PANE`, regardless of focus.
      Recheck its identity and generic name immediately before renaming.
      Respect manual renames, including ones made while the model was running.
- [x] After success, a manual rename, or exhausted attempts, do no further
      naming work. Reloading Pi in an already named window must not trigger
      another model call. Leave Pi session names and tmux session names alone.
- [x] Fail quietly on missing dependencies, timeouts, or invalid output.
      Discard stale results after shutdown or session changes.

## Approach

Create `packages/pi-tmux-name` and register its public extension entry point
in both the package and root Pi manifests. Use `session_start` for eligibility,
`input` for interactive text before expansion, and `session_shutdown` for
cleanup. An in-memory done flag is sufficient; no self-uninstallation or
persistent naming database is needed.

## Verification

Test with controlled model and tmux responses, including vague then clear
input, overlapping messages, manual rename during inference, invalid output,
and the attempt limit. Assert no further model or tmux calls after success.
Smoke-test in tmux with two windows: switch focus during naming, verify only
the intended window changes, then send another prompt and try `/reload`.
Confirm the name sticks and no naming activity appears in the conversation.

### Verification results

- Automated tests cover eligibility, bounded input, overlapping requests,
  malformed output, timeout, cancellation, and the three-attempt limit.
- In a fresh interactive Pi split pane, vague input left the window at `pi`.
  Clear input renamed it to `reset-test-db` while a different window had focus.
  Later prompts and `/reload` left the title intact and naming did not appear
  in the conversation.
- In a second fresh split pane with temporary diagnostic tracing, a manual
  rename made during a live inference survived a valid model response.
