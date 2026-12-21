---
id: '008'
title: 'Set up Pi session auto-tagging'
slug: 'set-up-pi-session-auto-tagging'
type: 'feature'
status: 'completed'
estimate: null
milestone: null
created: '2026-09-17'
updated: '2026-10-05'
scope: "session-tags"
---

# Set up Pi session auto-tagging

## Summary

Build a small Pi extension that automatically initializes session tags, persists them in the session transcript, and supports permission-controlled agent changes (manual commands are deferred). Tags are opaque strings: naming conventions belong to projects, not the extension.

## Context and decisions

The installed Pi version provides session names and conversation-tree entry labels, but no native session-level tag list. Extensions can persist non-context metadata using `pi.appendEntry()`.

Preserve the original goals of automatic tagging, consistency across worktrees, and machine-readable metadata for downstream tools. The earlier proposal for a dedicated `project-session` identifier is superseded by a generic `tags: string[]` representation.

Motivating use cases, not extension behavior:

- Billing agents find related transcripts and summarize work performed on a given day.
- Task postmortems consider multiple sessions and sub-agents rather than only the current session.
- Projects may use conventions such as `meljac`, `meljac__task-101`, and `meljac__task-101__subtask-002`.

The extension must not parse those conventions or infer project, task, or subtask identity. A project's instructions or skill can specify them. No generic tagging skill is needed for v1.

[Task 009](../009-pi-skill-for-auditing-session-groups-for-workflow-improvements/TASK.md) is a downstream consumer; its older references to a `project-session` identifier should be understood as project-defined tags under this plan. Discovery and reporting remain separate.

## Requirements

- [ ] Initialize tags automatically by merging configured defaults and inherited parent tags; trim strings, omit empty values, and deduplicate.
- [ ] Persist a complete tag-list snapshot as a custom session entry, excluded from model context. Document its stable custom type and payload for external readers.
- [ ] Treat tags as whole-session metadata: latest tagging entry in append order wins across branches, not just on the active conversation branch.
- [ ] Preserve saved tagging state on resume/reload, including an intentionally empty list; do not continually reapply defaults.
- [ ] Provide a `session_tags` tool for inspection, additions, removals, and replacements using whole-string arrays. `/tags` manual commands are deferred by user approval.
- [ ] Require confirmation for agent mutations by default. Explicit user-approved extension configuration may authorize unattended additions; removals/replacements remain confirmation-gated. Reject changes when required confirmation is unavailable.
- [ ] Reliably inherit parent tags into sub-agent sessions before their first turn, including isolated worktrees and nested children.
- [ ] Allow children to append project-specific tags using the ordinary tagging tool without changing parents or siblings.
- [ ] Integrate with the installed third-party sub-agent extension through its lifecycle contract, without forking it, modifying its skill, or replacing its dispatch tool.
- [ ] Keep other environment-file values out of tool output, model context, session metadata, and diagnostics.

## Approach

### Default sources: merge, not override

On initialization of a session with no saved tagging state, take the union of:

1. `.pi/session-settings.json` in Pi's working directory:
   ```json
   { "tags": [] }
   ```
2. The literal `PI_SESSION_TAGS` value from that working directory's `.env`:
   ```dotenv
   PI_SESSION_TAGS=meljac__task-101
   ```
3. Process `PI_SESSION_TAGS`, when present.
4. Parent-session tags supplied through the inheritance mechanism below.

Environment values are comma-separated. JSON tags remain ordinary strings. Missing sources contribute nothing. Personal `tags` are not a default source. Only `$PI_CODING_AGENT_DIR/session-settings.json` (normally `~/.pi/agent/session-settings.json`) may authorize `allowUnattendedAdditions`; project settings cannot. No unattended permissions are enabled as part of implementation.

Read the relevant `.env` value in local extension code, not through an agent file-reading tool. Do not execute/source the file, expand variables, or load unrelated values into the process environment. Document the supported literal syntax and report malformed configuration without echoing secrets. This avoids unnecessary model exposure; it is not a sandbox preventing an agent from independently reading files.

Track the project tags file so ordinary Git worktrees receive it. Separate user-owned scripting may generate worktree-specific `.env` values; that scripting is outside this task. Inheritance must work even when those scripts were not used.

### Session state

Append snapshots through Pi's session API rather than rewriting transcripts or maintaining a database. Reconstruct whole-session tags from all entries in append order; this is deliberately different from branch-relative conversational state.

Keep cached state keyed by session ID and refresh it on session transitions. A saved empty list is distinct from no tagging entry. New/forked/cloned session behavior must be tested so copied tagging state is preserved without reapplying defaults unexpectedly. If no tagging state was copied, initialize defaults; do not carry over current source-session state. Use custom type `agent-toolkit.session-tags` with `{ version: 1, tags: string[] }`; reject invalid latest metadata.

### Sub-agent inheritance without launcher changes

The installed `@gotgenes/pi-subagents` runs children **in-process** and loads parent extensions into children by default. Do not use process-wide environment mutation to pass per-child tags: concurrent children share that environment.

Its lifecycle contract provides:

```ts
'subagents:child:session-created'
// { sessionId, parentSessionId }
```

The event is dispatched synchronously before the child's extensions bind and before its `session_start` handlers run.

Use an extension-owned, session-ID-keyed registry accessible across extension instances (through Pi's shared event bus or a verified shared registry):

1. Register the child-parent relationship synchronously on the creation event and capture the parent's current tags.
2. During the child's `session_start`, merge the inherited snapshot with local defaults and persist it before the first turn.
3. Register the child's resulting state so its own descendants can inherit it.
4. Update registry state when tags change; isolate sibling state and clean up session lifecycle records.

Inheritance is a snapshot at child creation, not a live link: later parent changes do not retag an existing child. Saved child state takes precedence on resume.

Verify the shared-registry mechanism and lifecycle ordering against the installed package. The documented `subagents:child:bound` event runs after child initialization and can help detect missing initialization. If the tagging extension is excluded from children or inheritance fails, surface that failure rather than silently claiming reliable tagging.

Reference: `@gotgenes/pi-subagents/src/lifecycle/child-lifecycle.ts` and `src/lifecycle/create-subagent-session.ts`. Keep this integration narrow; no speculative support for unrelated launchers.

### Project-specific subtask tags

A project skill can tell the parent to include an instruction in its normal child prompt:

> Before starting work, add `meljac__task-101__subtask-002` to your session tags.

The child uses the same tagging tool:

```ts
session_tags({
  action: 'add',
  tags: ['meljac__task-101__subtask-002'],
})
```

Inherited tags are deterministic and present before the first turn. This additional tag depends on the child following the instruction; it is not guaranteed before the first model call. That trade-off is accepted to avoid a custom dispatch wrapper or prompt-parsing protocol.

A user-approved extension setting can pre-authorize additions so unattended children can do this. Skill text alone does not grant runtime permission. Verify that relevant child agent definitions expose the tagging tool; do not bypass third-party tool restrictions.

## Verification

- Default-source merging, whitespace/duplicate handling, absent files, malformed values, and narrow literal `.env` parsing.
- No unrelated environment values in outputs, persisted entries, or error messages.
- Persistence across resume, reload, session switching, tree navigation, forks/clones, and deliberate removal of every tag.
- Denied agent changes, approved changes, unattended additions when explicitly authorized, and missing-UI rejection.
- Parent/child/grandchild inheritance before the first turn, including script-free worktrees and parents with approved agent-added tags.
- Parallel siblings with distinct added tags; no cross-session leakage or mutation of ancestors.
- Clear diagnostics when the child extension or tagging tool is unavailable.
- Document how ephemeral sessions differ: in-memory tags cannot support later transcript discovery.

## Out of scope

- Tag discovery/search/indexing, historical backfill, billing reports, usage aggregation, or dashboards.
- Time-based task attribution, fork/usage deduplication, or exact per-task accounting in mixed-task sessions.
- Enforcing naming conventions, automatic semantic inference, or reading `TASK_ID`.
- A generic tagging skill, changes to third-party skills, or a custom sub-agent dispatch wrapper.
- Worktree-creation scripts.
- `/tags` manual commands (deferred by user approval).

Whole-session tags identify relevant transcripts; they do not by themselves allocate costs precisely between tasks. Downstream tooling owns that interpretation.

## Execution notes

User-approved scope: automatic initialization plus the agent tool only; both
project/personal filenames are `session-settings.json`, with personal-only
addition authorization. Forks preserve copied state, not current source state.
Project example uses `tags: []`; no personal permissions or agent definitions
were edited. The misplaced inheritance test moved into extension-local tests. Review fixes
change `config.ts` to use Pi's actual directory resolver and `inheritance.ts` to
refresh owner-local transcript state synchronously before snapshot capture, with
separate tool-refresh signals and plain invalid-state ownership tombstones.
`state.ts` remains behaviorally unchanged.

Integration uses real Pi 1.0.0 declarations and pinned local development peers.
Standard checks now include this extension, with narrow TypeScript coverage and
a scoped Prettier formatting lint check, leaving older extensions out of scope.
Tests cover real SessionManager/context exclusion/delayed persistence/forks,
real SDK binding/allowlist/nested structured results, and controlled permission,
transition, hierarchy, and concurrency cases.

Installed `@gotgenes/pi-subagents` 21.9.3 source confirms synchronous creation
before bind, bound after startup, separate buses, inherited extensions subject
to exclusions, and shutdown-before-disposal. Its default capability allowlists
exclude `session_tags`; the README provides an explicitly allowed user agent
example without editing any definitions. Its own dispatch tools are denied in
children; hierarchy tests exercise the lifecycle adapter contract, not enabled
recursive dispatch. Warnings report missing child initialization or tools rather
than claiming unavailable tagging succeeded.

Independent review found and regression tests now cover three fixes:

- Personal directory resolution delegates to Pi's `getAgentDir()`; empty/tilde
  overrides cannot read working-directory decoy authorization files. Subprocess
  tests isolate HOME/cwd and exercise both denied and personal-authorized cases.
- Initialization rereads authoritative metadata after awaited defaults IO,
  preserving/publishing concurrently saved `[]` or nonempty tags and rejecting
  newly invalid metadata instead of overwriting it. The authoritative recheck also
  runs when defaults IO rejects: saved metadata wins over configuration failure;
  absent metadata retains the sanitized failure. Rejection-path tests cover saved
  `[]`, invalid latest metadata, and absent metadata with malformed configuration.
- Inspection republishes external metadata; synchronous child-created signals
  refresh parent transcripts even without inspection. Invalid metadata/context
  cannot inherit older tags or expose raw errors. Owner tombstones, repair,
  replacement/disposal, and separate late tool-refresh behavior are tested.

Independent review also reported an offline installed `createSubagentSession`
factory check with real loader/binding and substituted environment discovery and
prompt/model-runtime boundaries: child tags were `['child-local', 'parent-only']`
before any prompt/model call. This reported machine-installed source check is
not persisted in the portable suite; the package is not a declared test dependency.
It does not remove live worktree/model/UI rollout gaps.

Verification: `pnpm type-check`, `pnpm lint`, `pnpm test` (100 tests across 6
files), and `pnpm task:validate -- 008` pass. Remaining rollout checks:
live model-driven third-party dispatch (including isolated worktree launch), real
terminal confirmation, and RPC-client confirmation round trips. These were not
run; automated SDK and lifecycle tests are not claims of live verification.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
