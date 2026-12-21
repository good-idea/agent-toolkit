---
id: "018"
title: "Create a sidebar conversation Pi extension"
slug: "create-a-sidebar-conversation-pi-extension"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-12-16"
updated: "2026-12-16"
scope: "sidebar"
---

# Create a sidebar conversation Pi extension

## Summary

Create a Pi extension for short-lived sidebar conversations: branch from the current conversation to explore a separate question, then return to the original point with a choice of what context to bring back.

## Desired experience

1. Start a sidebar with `/sidebar this is a separate question...` or natural language such as `Sidebar: this is my separate question...`.
2. Show a distinct sidebar chat, ideally overlaid on a muted primary chat. A modal or another clear indication that the user is in a sidebar is also acceptable, subject to design and Pi capabilities.
3. Continue chatting normally in the sidebar, with the usual Pi conversation capabilities.
4. Use convenient shortcuts to exit and return to the main conversation at the point immediately before the sidebar began, choosing no sidebar context, compacted context, or full uncompacted context.

## Requirements

- [ ] Support both the slash-command and natural-language entry points, passing the separate question into the sidebar without inadvertently adding it to the main conversation.
- [ ] Use Pi's existing tree/forking functionality to branch from the main conversation where practical; preserve the original return point and allow normal conversation in the sidebar.
- [ ] Clearly indicate sidebar mode and distinguish it from the primary chat; settle the exact UI after investigating what Pi supports.
- [ ] Provide discoverable shortcuts for all three exit choices: return without sidebar context, include a compacted summary of sidebar context, or append the full uncompacted sidebar context to the main thread. The return behavior and included content should be explicit to the user.
- [ ] Handle cancellation, failures, session resume/navigation, and any supported nesting without silently losing the return point or including sidebar context unintentionally. Decide and document behavior for unsupported cases.
- [ ] Package the extension under `packages/`, register exposed resources in both its own and the root Pi manifests, and document usage and loading.
- [ ] Add behavior-focused tests for entry, branching and return point, each context choice, and relevant failure/recovery cases; verify the UI and shortcuts in Pi. Run repository checks and CI-equivalent checks.

## Design and investigation first

Before implementation, brainstorm the interaction and technical design with the user and agree on an approach. Review Pi's current tree, fork, session, and UI extension capabilities, and look for existing Pi extensions that provide similar sidebar workflows or interact with tree/fork functionality. Record relevant findings and tradeoffs in this task or linked notes. Do not assume an overlay can host a normal Pi conversation or that a particular branching or context-transfer API exists.

Resolve at least: the appropriate tree versus fork model and exact return point; how natural-language detection avoids accidental activation; what constitutes compacted and full context (including tool activity); how context is inserted into the main conversation; shortcut and UI behavior; persistence, resume, and nesting; and what happens when compaction or navigation fails. If Pi cannot support the desired experience, present feasible alternatives and obtain agreement before changing scope.

## Verification

Test that each exit mode resumes from the original main-thread point and includes only the selected sidebar context, including after multiple sidebar turns. Exercise both entry forms, UI indication and shortcuts, and failure/recovery and session navigation as supported by the agreed design. Check package registration and run `pnpm type-check`, `pnpm lint`, `pnpm test`, and `mise exec -- just ci`.
