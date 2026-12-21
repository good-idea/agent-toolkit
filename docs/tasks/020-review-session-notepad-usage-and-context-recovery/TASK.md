---
id: "020"
title: "Review Session Notepad usage and context recovery"
slug: "review-session-notepad-usage-and-context-recovery"
type: "research"
status: "open"
estimate: null
milestone: null
created: "2026-12-16"
updated: "2026-12-16"
scope: "session-notepad"
---

# Review Session Notepad usage and context recovery

## Summary

**Thread B, parked until [Session Tracker MVP (A)](../019-build-the-session-tracker-mvp/TASK.md) is finished.** This is a review of [Session Notepad (#013)](../013-create-a-simple-session-notepad-pi-extension/TASK.md), not the later Session Tracker usage study.

## Handoff after compaction

The original goal was conversational continuity. In the Barney Rubble and Mr. Slate analogy, Barney remembers the scheduling question while Slate deals with rubble, then brings them back to the unanswered question. He neither changes the agenda silently nor reads the clipboard aloud on every detour.

This review itself arose as a tangent while planning A. The question is whether Notepad actually preserves a goal, parked ideas and the next action through interruptions, without excessive prompting. Revisit whether a lightweight note, structured threads or both best serve ordinary conversations. Do not assume the orchestrator should always load either.

At planning time the implementation was in the 013-session-notepad worktree, not enabled by default. Its packages/session-notepad/index.ts supplied instructions and the full note (even an empty placeholder) at before_agent_start, once per agent run, not per internal tool call. The default local session-notepad directory was absent. These are observations to recheck, not evidence that the behavior failed. Read the current implementation and package README, not just the original task description.

## Requirements

- [ ] Verify installation, configured agent data directory, activation frequency and primary versus child behavior. Distinguish non-use from an unavailable extension.
- [ ] Inspect available local Markdown notes against relevant session turns for goal quality, missed or abandoned threads, stale items and recovery after compaction. Report anonymized findings only; do not commit notes or transcripts.
- [ ] If real examples are missing, run a controlled goal → tangent → return trial including resume or compaction. Check whether the original next action survives without a reminder from the user.
- [ ] Compare current injection with on-demand retrieval and resume or compaction reminders. Assess context cost and reliability, including whether Session Tracker threads would help.
- [ ] Recommend retaining, changing, combining or retiring the behavior. Separate observed evidence from proposals; defer implementation pending review.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
