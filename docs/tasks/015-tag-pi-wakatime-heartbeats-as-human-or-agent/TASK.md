---
id: "015"
title: "Tag Pi WakaTime heartbeats as human or agent"
slug: "tag-pi-wakatime-heartbeats-as-human-or-agent"
type: "feature"
status: "completed"
estimate: null
milestone: null
created: "2026-12-11"
updated: "2026-12-16"
scope: "pi-wakatime"
---

# Tag Pi WakaTime heartbeats as human or agent

## Summary

Build a Pi WakaTime extension that distinguishes heartbeats representing human participation from heartbeats representing agent activity.

## Context

The existing `pi-wakatime` plugin records Pi lifecycle and tool activity, but its Pi sender and `coding`/`ai coding` categories do not establish whether a person is actively participating or an agent is working autonomously. The distinction is intended to support later analysis and potentially different billing treatment, without claiming that all Pi activity is agent-only.

## Requirements

- [x] Provide a Pi extension that emits WakaTime heartbeats with a distinguishable human or agent classification while retaining the correct WakaTime project attribution.
- [x] Respect the project name in a directory’s `.wakatime-project` file, including when Pi runs in a subdirectory. Preserve normal CLI project detection when no marker applies.
- [x] Support distinguishing a person's interactive Pi work from autonomous agent work; define how the classification is selected or overridden, without treating every Pi event as autonomous.
- [x] Do not silently claim certainty where human participation cannot be established; define and document how ambiguous activity is handled.
- [x] Verify that the chosen heartbeat identifier survives WakaTime ingestion and is distinguishable in the read API; document any limitations in WakaTime's own dashboard. Do not assume arbitrary category tags are supported.
- [x] Handle concurrent sessions and mode changes without leaking one session's classification into another. Document how to avoid duplicate activity when replacing or running alongside the existing `pi-wakatime` extension.
- [x] Include tests for classification, heartbeat construction, transitions, concurrency and error handling, plus installation and usage documentation.

## Approach

Build a small replacement extension under `packages/`, informed by
`pi-wakatime` but limited to session activity. Reuse the installed
`wakatime-cli` and its normal configuration, project detection, privacy
settings, and offline handling. Do not install or update the binary from
inside Pi. Unlike a retrofit, this trades per-file and line-change metrics
for an unambiguous label on each session heartbeat without changing real
file paths.

### Classification

- In automatic mode, a confirmed interactive TUI submission is a `human`
  activity event. Check the actual Pi event wiring before relying on a
  source label; neither TUI mode nor `hasUI` alone proves human input.
- Model/tool activity without an explicit mode is `unknown`, even after
  a human prompt. RPC, print mode, and extension-driven activity do not
  prove autonomy or human involvement. An idle session is not activity.
- Provide a session-local `auto` / `human` / `agent` override and an
  explicit startup option for unattended jobs. An override describes
  the operator’s declared mode, not detected presence. Changes apply
  prospectively; queued heartbeats retain their original label and time.
- Rate-limit by session and label without suppressing the first event
  after an explicit mode change. Start fresh on session replacement.
  Shutdown cleans up pending work without generating new activity.

### Project attribution and read-back

- Anchor a synthetic, unsaved file entity under Pi’s working directory
  so the CLI can discover `.wakatime-project` in parent directories.
  Don’t pass an explicit `--project` or substitute a Git/worktree name.
  A loopback test with CLI v2.15.0 confirmed marker-based attribution
  from a nested directory for both a real file and an unsaved synthetic
  file, with the marker name differing from the directory name.
- WakaTime’s native `coding` / `ai coding` categories and
  `human_line_changes` / `ai_line_changes` fields describe activity and
  code authorship, not whether a human was present. Do not repurpose
  them as attendance labels.
- Use the exact synthetic entity basenames `.pi-activity-human.wakatime`,
  `.pi-activity-agent.wakatime`, and `.pi-activity-unknown.wakatime` as the read contract.
  Consumers can classify a Pi heartbeat by basename, whether or not
  the path includes directories. Untagged heartbeats do not establish
  human presence. Keep a normal Pi plugin identity and do not encode
  model names or use WakaTime categories as classification.
- Verify settings that hide or rewrite file names and queued/offline
  replay before rollout. If privacy settings erase the identifier,
  document the limitation rather than bypassing them. A readable raw
  heartbeat does not imply a WakaTime dashboard breakdown or a billable
  duration.

#### Live read-back

Three test heartbeats sent with CLI v2.15.0 to
`pi-wakatime-015-roundtrip-test` were read back from
`GET /users/current/heartbeats` using the journal reader’s existing OAuth
authentication. All three kept the project from the parent marker and
the exact tagged entity basenames, under a relative path with
`--hide-project-folder`.

A separate prototype with a different plugin label per activity returned
distinct `user_agent_id` values. Joining to the paginated `/users/current/user_agents` endpoint preserved the test
`--plugin` tags in `value`, but these records were on page 2; the
journal’s current user-agent lookup only requests the first page.
Prefer the entity basename: the journal can classify directly from
the heartbeat without a second lookup. No journal code, time entries,
or billing rules were changed.

A loopback CLI test forced offline queuing and replayed all three
heartbeats with their project and entity labels intact. With
`--hide-file-names '.*'`, the CLI sent `HIDDEN.wakatime`, which is
intentionally not classifiable. The fixed suffix keeps the activity
label out of the extension portion that the CLI preserves.

### Review slices

1. Prove the CLI-to-API round trip and project attribution before
   implementing the extension. The live round trip above verifies the
   contract; the loopback tests cover privacy and offline replay.
2. Implement event selection, explicit modes, throttling and a
   non-blocking CLI sender. Test classification, CLI arguments,
   session replacement, rapid mode changes, concurrent sessions, and
   missing CLI / timeout / failure behavior. Never send prompt text
   or tokens as part of the custom tag.
3. Register the entry point in the toolkit’s Pi manifest and document
   CLI setup, modes, project attribution, and migration. Disable the old
   `pi-wakatime` wherever it is loaded before enabling the replacement;
   also avoid loading both the toolkit and its standalone extension.
   Verify resource discovery and run repository checks.

### Non-goals

No per-file or line-change metrics in v1, idle/prompt-composition timing,
journal or billing integration, historical reclassification, or separate
ledger. Ask before committing implementation slices.

---

## Postmortem

**Models:** gpt-6.2-sol (implementation), gpt-6.3-astra (verification and closure).

**Cost:** $0.90 recorded for the implementation worktree session. Closure shared a session with unrelated work.

**Learnings:**

- Testing the read API first exposed the pagination problem with plugin labels. The entity basename avoids that lookup while preserving CLI privacy controls.
- Pointing the entire global Pi package at the test worktree hid newer skills on main. Test a single extension in isolation rather than switching the entire toolkit.
