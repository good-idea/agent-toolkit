---
id: '002'
title: 'Session Tracker v1'
slug: 'session-tracker-v1'
status: 'open'
created: '2026-12-22'
updated: '2026-12-22'
---

# Session Tracker v1

Return to a long conversation, see what needs attention without asking a model, and resume agreed work without reconstructing the plan. Keep the Pi CLI experience working while adding a second client in Roam. [Discovery and decisions](DISCOVERY.md) explains the boundaries.

## Delivery order

025 → 026 → 027 is the first usable two-harness release. After 027, 028 and 029 are independent. 030 needs 028, not 029. Each task lands on main with its prerequisites already merged; no milestone branch or coordinated cutover.

### [025 · Extract the Session Tracker application](../../tasks/025-extract-the-session-tracker-application/TASK.md)

I can use the existing Pi CLI workflow with WorkItem terminology and run the same tracker application from an ordinary terminal without a Pi installation. [User tests](../../tasks/025-extract-the-session-tracker-application/USER-TESTS.md)

### [026 · Introduce Tracker Configs and Extensions](../../tasks/026-introduce-tracker-configs-and-extensions/TASK.md)

I can configure general, coding and research workflows in TypeScript without editing core code. The current coding workflow retains its safeguards. [User tests](../../tasks/026-introduce-tracker-configs-and-extensions/USER-TESTS.md)

### [027 · Build the Pi Roam Session Tracker plugin](../../tasks/027-build-the-pi-roam-session-tracker-plugin/TASK.md)

I can install one Roam plugin, choose different defaults for different workspaces and use a private, interactive tracker alongside each conversation. [User tests](../../tasks/027-build-the-pi-roam-session-tracker-plugin/USER-TESTS.md)

### [028 · Improve session awareness and context recovery](../../tasks/028-improve-session-awareness-and-context-recovery/TASK.md)

After a break or compaction I can see where I left off without a model call, and the agent can resume agreed work without a reconstructed plan. [User tests](../../tasks/028-improve-session-awareness-and-context-recovery/USER-TESTS.md)

### [029 · Improve tracker interaction and navigation](../../tasks/029-improve-tracker-interaction-and-navigation/TASK.md)

I can capture a tangent without interrupting the agent, browse large trackers without changing focus and archive subjects without losing their history. [User tests](../../tasks/029-improve-tracker-interaction-and-navigation/USER-TESTS.md)

### [030 · Introduce scope-aware agent continuation](../../tasks/030-introduce-scope-aware-agent-continuation/TASK.md)

With explicit opt-in I can let the agent continue through agreed work and small necessary discoveries without repeatedly saying “continue”, while retaining control of scope, decisions and restricted actions. [User tests](../../tasks/030-introduce-scope-aware-agent-continuation/USER-TESTS.md)

## Merge and review

- Explore first. Verify current paths, tooling and host APIs. Treat examples as guidance, not an implementation mandate. Agree on slices and commit boundaries per repo rules. Do not assign estimates. If formal decomposition is needed, link each SUBTASK.md from its parent.
- Keep application changes and consumer updates together. Verify toolkit registration, real Pi CLI loading, tools, overlay, footer, recovery and affected companions on each merge. Test the standalone client and Roam where affected. Report failures, limitations and unsupported scenarios honestly.
- The implementing agent owns automated tests, fixtures, integration checks and regression work. Before human review, deliver a short change summary, test results, installation/reload steps, disposable fixtures, exact interactions, expected results, known differences, compatibility notes and cleanup. Do not use personal tracker files as fixtures.
- Joseph’s final review is a usability pass using each USER-TESTS.md, not a substitute for technical checks. Leave human boxes for him. Observe repository approval rules for closure; planning is not commit or merge permission.

## End-to-end check

On Monday, run a bounded coding assignment in Pi CLI and capture a tangent without interrupting it. In Roam, compare universities, park ideas and change subjects. On Tuesday, reopen both without sending a message. Identify the active work, decisions and next actions, then say “Continue” where authorized. Neither session should borrow the other’s memory or permissions.
