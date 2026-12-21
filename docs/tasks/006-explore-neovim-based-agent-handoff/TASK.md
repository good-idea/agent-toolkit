---
id: "006"
title: "Explore Neovim-Based Agent Handoff"
slug: "explore-neovim-based-agent-handoff"
type: "research"
status: "open"
estimate: null
milestone: null
created: "2026-09-17"
updated: "2026-11-11"
scope: "review"
---

# Explore Neovim-Based Agent Handoff

## Summary

Investigate Neovim-based tooling for the two-way agent collaboration loop: presenting agent work for human review, and returning line-attached human feedback to an agent. Compare existing plugins with Tuicr and Markdown summaries, including quickfix-based navigation, inline comments on diffs, and clipboard export. Prefer composing existing tools over building another review UI.

## Context

Agent handoff—the transition of work from an AI agent to a human developer—is a critical part of the AI-assisted workflow. Currently, options include Tuicr (terminal UI) or Markdown summaries. A Neovim-based approach could improve developer experience by integrating directly with the editor and leveraging familiar Neovim conventions like quickfix lists to navigate to relevant files and line numbers.

The user currently uses `tuicr` for unstaged work, individual commits, and commit ranges. They like its minimalism and especially its comments rendered inline on the diff, but would prefer not to need a separate tool. The common handoff is copying a local review to the clipboard and pasting it into an agent conversation; GitHub or other provider integration is optional. On follow-up, the user chose to incorporate this review-tooling exploration into task 006 rather than create a separate task.

## Requirements

- [ ] Research existing Neovim-based handoff, presentation, and inline review tools, starting with the candidates below
- [ ] Understand the Tuicr approach and identify its strengths/limitations
- [ ] Explore what a quickfix-list-based handoff would look like in practice
- [ ] Compare effectiveness of different presentation approaches (quickfix vs. Tuicr vs. Markdown summary)
- [ ] Assess feasibility of integrating with existing Pi tooling and workflows
- [ ] Evaluate inline comment rendering on diffs, including line/range comments on added and deleted code
- [ ] Verify support for unstaged-only changes, staged changes, individual commits, and arbitrary commit ranges; distinguish documented support from tested behavior
- [ ] Evaluate clipboard-friendly export with file/line locations and enough code or diff context for an agent to act on feedback
- [ ] Check persistence, comment drift after agent edits, revision-side identity, dependencies, and Diffview buffer lifecycle behavior
- [ ] Recommend an existing plugin/composition, retaining Tuicr, or a narrowly scoped extension; do not assume a new plugin is needed
- [ ] Document findings and recommendations for next steps

## Approach

1. **Explore existing tools**: Compare Tuicr with the candidates below. Separate diff browsing, inline comment collection, and agent-to-human presentation rather than assuming one plugin must provide all three.
2. **Trial the closest matches**: Start with margin.nvim plus Diffview, agent-review.nvim for explicit Diffview integration, and hunk-review.nvim for a complete unified-diff review UI. Verify advertised behavior in a disposable repository before changing personal Neovim configuration.
3. **Evaluate trade-offs**: Review the same small changeset through each viable workflow. Include a deletion-side comment, a range comment, switching files, exporting feedback, and editing code after commenting. Compare setup friction, clarity, dependencies, and agent handoff quality against Tuicr.
4. **Prototype only if needed**: Sketch or build a minimal quickfix handoff or missing annotation/export glue only after identifying a concrete gap and agreeing on implementation scope.
5. **Document results**: Record a comparison and recommendation, including limitations and whether current approaches are sufficient.

## Prior Research

The following findings come from GitHub repository searches and README inspection during the conversation that expanded this task. They are documentation-level findings, not installation or runtime verification. These are small projects; recheck maintenance and compatibility before adoption.

### Closest candidates

| Tool                                                                 | Documented capabilities                                                                                                                                                                                                              | Fit and caveats                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [margin.nvim](https://github.com/orestisfl/margin.nvim)              | Decorates existing buffers with virtual-line comment boxes; line/range comments; project JSON persistence; quickfix navigation; Markdown export containing the related diff hunk in diff windows, or code context in normal buffers. | Closest annotation layer to pair with Diffview. Generic diff-window support is documented, but historical Diffview buffer compatibility and old/new revision identity still need testing. `:Margin export` opens an editable/yankable export buffer; direct clipboard export is not claimed here. |
| [agent-review.nvim](https://github.com/tuliopaim/agent-review.nvim)  | Explicitly builds on optional Diffview; `:ReviewDiff` accepts Diffview arguments; inline line/range comments; old/new-side metadata; resolve/unresolve; agent-processing skill.                                                      | Direct prior implementation of Diffview plus review comments. Stores `.review/comments.json`, automatically excluded through `.git/info/exclude`. Documented handoff is agent-readable JSON rather than clipboard export. Uses captured code to help relocate comments.                           |
| [hunk-review.nvim](https://github.com/shaunchander/hunk-review.nvim) | Own file explorer and unified diff UI; inline block/line/range comments; uncommitted and target/main branch comparison modes; clipboard text export with locations/code blocks; structured JSON export.                              | Closest documented end-to-end Tuicr replacement inside Neovim. Depends on snacks.nvim rather than Diffview. Uncommitted mode uses `git diff HEAD`, not unstaged-only changes. Arbitrary commit ranges are not documented in the inspected README.                                                 |
| [local-review.nvim](https://github.com/ssundarraj/local-review.nvim) | Inline review comments intended to complement Diffview, Neogit, or normal buffers; navigation; Telescope picker; copy/paste-friendly export; agent skills.                                                                           | A small bring-your-own-diff annotation layer. `:LocalReviewExport` deletes exported comments by default; `:LocalReviewExportPreserve` retains them. Verify revision-buffer behavior and export UX.                                                                                                |
| [postilla.nvim](https://github.com/eltonsst/postilla.nvim)           | Line/range annotations; virtual-line or end-of-line markers; split/float comment editor; persistent sessions; code relocation and stale-comment detection; direct clipboard export in revdiff-compatible format.                     | Strong regular-source-buffer-to-agent workflow. README explicitly says it is not a diff/merge tool; revision-aware Diffview compatibility needs verification. Ambiguous or changed anchors block export until the comment is deleted and recreated.                                               |

### Other prior work

- [ano.nvim](https://github.com/LuxxxLucy/ano.nvim): local line/selection annotations, resolve/reopen, preview, persisted project state, and `:AnoYank` for Markdown clipboard export. Verify whether its virtual-text display meets the desired full inline-comment UX.
- [localreview.nvim](https://github.com/aneveux/localreview.nvim): dependency-free local annotations, virtual-text review-count hints, floating comment viewer, and adjacent JSON storage. Its README documents that line movement is not persisted across reopening, so stored positions can drift. Less directly suited to full inline comment boxes and clipboard review handoff.
- [crit.nvim](https://github.com/ammar-ahmed22/crit.nvim): frozen review snapshots, combined old/new code view, comments, and agent submission through the external `crit` binary. Although repository search described it as Diffview-backed, the inspected README says no diff-rendering plugin is required. Adds another tool and session protocol, so it is less aligned with the minimal clipboard-first preference.
- [Diffview](https://github.com/sindrets/diffview.nvim): foundation for local working-tree/index, commit, and range diff browsing, but not a native review-comment/export system by itself.
- [mini.diff](https://github.com/nvim-mini/mini.diff) and [gitsigns.nvim](https://github.com/lewis6991/gitsigns.nvim): useful lightweight diff/hunk navigation foundations, not complete comment-collection workflows.
- [octo.nvim](https://github.com/pwntester/octo.nvim): GitHub PR review option if hosted review becomes important; not the primary arbitrary-local-diff workflow.

### If an extension is still necessary

Neovim extmarks with `virt_lines` can render multiline comments beneath code without modifying source text, including read-only buffers. Keep review data separate from rendered extmarks and redraw when Diffview creates or changes buffers. Store at least review identity, repository-relative path, old/new side, line/range, and comment body.

The harder areas are revision-buffer identity, buffer recreation, long-comment wrapping and pane alignment, and reattaching comments after agent edits or new commits. Extmarks track edits within a live buffer but do not automatically preserve meaning across regenerated diffs. Prefer documented Diffview hooks over private internals. A minimal fallback would support one active review, inline comments, floating/split editing, and Markdown clipboard export without promising cross-revision reattachment.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
