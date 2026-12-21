---
id: "012"
title: "Build and evaluate hierarchical CONTEXT.md guidance and Pi extension"
slug: "build-and-evaluate-hierarchical-context-md-guidance-and-pi-extension"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-11-02"
updated: "2026-11-02"
scope: "context-md"
---

# Build and evaluate hierarchical CONTEXT.md guidance and Pi extension

## Summary

Define a lightweight convention and skill for hierarchical, directory-local
`CONTEXT.md` guidance, build a Pi extension that automatically supplies that
guidance as agents read and edit a codebase, and evaluate whether it improves
architectural compliance enough to justify the mechanism.

## Context

Source brief:
`~/journal/journal/to-do/context-md-skill-pi-plugin-brief.md`.

Global instructions should not need to describe every architectural layer.
Directory-local context can document boundaries, invariants, conventions, and
design expectations only when an agent works in the relevant subtree.

Keep the roles distinct:

- `AGENTS.md`: how the agent should work.
- `CONTEXT.md`: how this part of the codebase works.
- `SKILL.md`: how to perform a particular kind of task.

For example, controller context could require delegating authorization to
`ResourcePolicy` and keeping business logic outside controllers; utility context
could require pure functions, no I/O, and focused tests.

## Requirements

### Convention and skill

- [ ] Specify where `CONTEXT.md` files may appear, parent-to-child inheritance,
      conflict handling, and how agents should interpret supplied guidance.
- [ ] Support nested chains such as root → `src/` → `src/controllers/` →
      `src/controllers/admin/`; local guidance supplements or overrides broader
      guidance as defined by the convention.
- [ ] Provide a reusable skill and examples for writing concise, durable,
      architectural context rather than miscellaneous instruction dumps.
- [ ] Keep any `AGENTS.md` explanation short; do not rely on a long manual
      filesystem-search procedure.

### Pi extension

- [ ] Detect when an agent begins working with a path and automatically supply
      the applicable context chain early enough to guide the relevant operation.
- [ ] Load context progressively: agents that never enter a subtree should not
      receive that subtree's guidance.
- [ ] Avoid repeatedly injecting unchanged context; detect changed context files
      and refresh the supplied guidance.
- [ ] Cover important filesystem operations, including reading, editing, and
      creating files, rather than supporting only one read-tool path. Document
      supported routes and any limitations, including shell and CodeMode access.
- [ ] Make loaded context and refreshes visible/auditable in the Pi interface or
      transcript.
- [ ] Document discovery boundaries, path handling, and lifecycle behavior,
      including how deduplication behaves across session resume and compaction.
- [ ] Place the extension project under `packages/` and document installation
      and usage.

### Evaluation

- [ ] Create a small reproducible benchmark where correct changes depend on
      local architecture: utilities, controllers, model methods, child overrides,
      and changes spanning multiple layers.
- [ ] Compare the same tasks under three configurations: no local context,
      `AGENTS.md` instructions to locate context manually, and automatic injection.
- [ ] Measure architectural compliance as the primary outcome, plus discovery
      reliability, unnecessary context, reviewer correction rate, additional tool
      calls/tokens/latency, auditability, and context maintenance quality.
- [ ] Record results, limitations, and a recommendation on whether to adopt the
      convention and whether the extension materially improves on manual lookup.
      A negative or inconclusive finding is a valid evaluation outcome.

## Approach

1. Before implementation, review the installed Pi extension documentation and
   examples. Identify supported hooks and injection timing, especially for edits,
   shell operations, and CodeMode; document gaps before choosing a design.
2. Specify the convention and inheritance semantics with representative examples.
3. Implement a minimal extension with path-scoped discovery, deduplication,
   refresh, and observable context delivery. Resolve repository boundaries,
   missing/deleted context, and session lifecycle behavior explicitly.
4. Exercise the supported operation routes and run the three benchmark
   configurations against equivalent tasks and review criteria.
5. Summarize evidence and recommend adoption, iteration, or stopping. Optionally
   compare nested `AGENTS.md`/`CLAUDE.md` or other scoped-instruction systems if
   useful; feature parity is not a requirement.

## Testing strategy

Verify observable guidance delivery and resulting behavior, not just internal
lookup helpers. Cover parent/child ordering and conflicts, unrelated subtrees,
repeated access, changed context, absent context, new files, cross-layer edits,
and the documented session lifecycle. Check that guidance arrives before an edit
that depends on it. Test each supported filesystem route and disclose unsupported
ones rather than implying universal coverage.

Run the repository's standard checks and CI-equivalent workflow for the eventual
implementation. Keep benchmark results separate from deterministic correctness
tests.

## Planning notes

This task is open and unestimated. Decompose convention, extension, and evaluation
into independently trackable subtasks before execution when warranted by the
human-set estimate and task workflow.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
