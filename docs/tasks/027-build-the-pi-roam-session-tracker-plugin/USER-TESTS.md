# 027 · Usability review

[Task](TASK.md) · [Review handoff](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review)

**Goal:** I can install one Roam plugin, choose different defaults for different workspaces and use a private, interactive tracker alongside each conversation.

**Prepare for Joseph:** An installable plugin, two disposable workspaces, research and budgeting configs, and a session override. Supply exact commands or controls for this build. Use disposable data, not personal sessions. Leave boxes unchecked for the human reviewer.

## 027.1 · Install

Follow the installation guide and find settings and the panel.

- [ ] The plugin works independently, and Pi CLI still loads normally.

## 027.2 · Choose defaults

Select Research and Budgeting for different workspaces. Override one new session. Change a workspace default.

- [ ] New trackers inherit the intended config, overrides work and existing choices stay fixed.

## 027.3 · Ordinary chat

Ask a one-off question, then inspect status.

- [ ] Neither action creates a tracker or forces a planning workflow.

## 027.4 · Research

Ask “Track Washington, Toronto and MIT; investigate funding, advisors and requirements. Start with Washington.”

- [ ] The panel shows subjects, not a compulsory to-do list. Washington has focus. No summary request is needed.

## 027.5 · Edit both ways

Have the agent add a WorkItem. Edit its next action in the panel and ask the agent to inspect it.

- [ ] Both sides see the same state; unrelated data survives. A stale edit cannot silently overwrite newer work.

## 027.6 · Isolate

Open a second research session and start tracking.

- [ ] Configuration is inherited but content and focus are independent.

## 027.7 · Restart

Reopen Roam and the original conversation without messaging Pi.

- [ ] The panel shows the saved state and correct config.
