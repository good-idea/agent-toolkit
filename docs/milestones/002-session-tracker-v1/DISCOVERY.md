# Designing Session Tracker v1

Planning notes for [the milestone](MILESTONE.md), not a postmortem or a claim that the proposed APIs work. The linked TASKs own the requirements. Recheck host features against the versions installed when building.

## How the question changed

We started by asking how to share a Pi CLI extension with Roam. The tempting answer was to make a tracker a permanent project object shared by many agents. That would solve the wrong problem. Joseph already has a Kanban system: Git-backed TASK directories hold collaborative specs, research, audits, reviews and decisions worth retaining. A TASK describes what we agreed to deliver. A conversation records what happened. Neither is a good answer to “what was I halfway through when I left yesterday?”

The old tracker grew out of three frustrations: disappearing small follow-ups, agents needing another nudge after each step, and the human having to ask a model to reconstruct a status table. A successful tracker can be deleted after the work is done. Disposable does not mean transient: the same person may spend six months in a PhD applications conversation. Actual applications and deadlines that cannot be lost belong in a durable system, linked from the tracker.

Three scenarios kept the design honest:

- **Coding:** a few subjects, many WorkItems, dependencies, workers and a review of an exact revision. “Ready” on a row need not mean it can start.
- **Research:** many subjects and few WorkItems. A question about funding belongs under the relevant university even if it came up during a discussion about another school. Capturing it must not change focus. No need to manufacture a commitment from every idea.
- **Travel:** compare hotels, detour into trains, then return. A parent describes subject matter, the return trail describes navigation, and a dependency describes ordering. None implies either of the others. Shortlisting a hotel never grants permission to book it.

A **Thread** is a subject worth returning to. A **WorkItem** is a focused piece of work with a recognizable completion condition, including research or a decision. “Patch” implied a diff; “Task” collides with the durable TASK system. Keep the familiar ready, active, waiting, blocked, parked and done vocabulary. Avoid turning the application into a configurable Kanban engine.

## Extract what already works

Start with the existing `packages/pi-cli/session-tracker/` package. At planning time `src/app.ts` exposes `executeTracker`, `src/commands.ts` handles mutations, `src/report.ts` computes views, and `src/session.ts` and `src/store.ts` resolve private local storage, validate paths and lock operations. The native adapter and the standalone CLI already share a useful boundary. The latter belongs with the application; it is not the Pi CLI extension.

Preserve the local snapshot and revision-matched event history. The history is a diagnostic trail, not a complete replay log. A write lock serializes writers but does not prevent an old open form from overwriting a newer edit. Test stale-sensitive mutations. Watchers should reread consistent state through the store, not parse half a write. An absent session and an incomplete tracker are different. Never auto-initialize over corrupt data or steal locks. Do not use a synced directory as a distributed lock service.

One originating session, one private tracker. No live cross-session coordination. [024](../../tasks/024-clone-session-tracker-state-into-a-new-pi-session/TASK.md) addresses explicit copying separately. No Durable document storage, global inbox, network API or menu bar app is required. The library and standalone CLI leave other clients possible.

## The most useful design review: facts, judgments and instructions

A fresh architecture review suggested that the application should accept **one composed configuration**. It need not arbitrate a graph of independently installed plugins. Developers can assemble Tracker Extensions with ordinary imports, know which other modules exist, and choose ordering themselves. A coherent coding workflow may be one extension. No extension is required to use the general tracker.

| Concern       | Example                                                   | Owner                                                  |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------ |
| Fact          | A worker ID, review round, recorded status or next action | Validated snapshot and operations                      |
| Judgment      | Whether a prerequisite counts as complete and why         | Deterministic evaluation                               |
| Instruction   | Recheck downstream work after reopening a prerequisite    | Guidance for the agent                                 |
| Action        | Dispatch a worker or open a review viewer                 | External skill/tool                                    |
| Authorization | Whether this work or action was agreed                    | User and applicable policy, never inferred from status |

Keep the application independent of model calls. Have each consumer use the same evaluation rather than implementing its own readiness rules. A useful result distinguishes start blockers, completion blockers, human attention and hints, with sources and reasons. A technical block is not necessarily a decision request. Extra rules may add constraints, not waive core invariants. Classification in 030 is advisory and separate.

## How much extension machinery is enough?

Consider three levels: plain JSON for notes that nothing depends on; validated data when other code needs predictable fields; managed state when correctness depends on a transition. A command may carry an input contract, description and domain mutation shared by adapters. Keep operation-specific guards even if the agent can inspect the raw JSON. Do not expose a generic edit path that can manufacture an approval.

For example, the primary agent can dispatch through Squire, verify the result and record returned IDs. It does not need a hook that calls Squire whenever status changes. The review skill owns how to use Lumiere. The coding configuration owns how to track an actual review round. Preserve the distinction between working-tree feedback and pinned revisions. For pinned rounds, match handoff ID, exact revision and verified viewer identity. Reject late feedback even if the same commit appears in a new round. Reopening can supersede approval. Changes requested is not completion. Silence, a closed viewer and “done” do not grant merge permission. No Tuicr support.

Use instructions first where judgment suffices. If A is reopened after B depended on it and finished, ask the agent to check whether B remains valid before relying on it for C. Preserve historical evidence. Only build prerequisite generations if observed failures warrant the complexity.

## Configuration is not activation

A harness offers available configs; settings select a default; initialization records the choice. One Roam plugin can offer General, PhD Research and Budgeting. A workspace default or a nearer session override selects a config, not a shared snapshot. The standalone CLI operates in the originating harness configuration. Extra available configs should not invalidate old trackers.

Use `version` for config semver, distinct from the file format. A clarification can be a patch; compatible optional data a minor; renaming persisted fields or changing completion semantics incompatibly a major. Even parseable data can be semantically incompatible. Prefer same major with installed version at least as new as stored; document the exact rule including pre-1.0 if used. Validate data too. Explain expected versus actual on failure. No silent fallback, automatic migrations or dual writes. Recovery means copying an inactive tracker, retaining the original and validating both files before use.

## Harness exploration leads

- Share procedural principles, not hardcoded host instructions. A config can refer to separately advertised skills. Explain how each host discovers them and what to do when missing. A missing viewer prevents a dependent review action, not unrelated reading. CLI package skills are not automatically advertised in Roam.
- For Roam, start with `pi:pi-roam`, `pi:writing-plugins`, `pi:plugins`, `pi:harness` and `pi:ui-extension-points`. Investigate override kinds for defaults, `thingTools` for actions, `thingHarness` for bounded context and `SessionParts` for a panel. Keep server access checks separate from UI visibility. For CLI inspect the installed extension types, session events, tool registration, prompt hooks, commands and TUI. Do not assume hook parity.
- A recovery view should work before any message. A prompt section is different: include only salient changes, not an entire notebook. Bound noise and token use. A status read never starts work.
- In 030 separate “ready?”, “in scope?” and “permitted?”. Compare a necessary fixture update with an adjacent redesign and a prohibited deployment. Prefer explicit rules, test ambiguity against labeled cases and measure whether a classifier earns its cost. Inspect actual yield/settle semantics, stop behavior and loop limits before attempting continuation.

## Questions to preserve, not promises

Carry these into the application’s QUESTIONS.md in 026. Promote them only when evidence warrants it. Basic archive and navigation are already planned for 029.

- Does a session with hundreds of threads and zero WorkItems need thread-level attention, narrower objectives, subtree queries or different context budgets? Are named presentation profiles actually necessary beyond configs?
- Do existing `source`, `references`, event references and linked Markdown need labels, typed targets or navigation to the original discussion? How would a user promote a finding to a durable document without a second status table?
- When does archiving need special handling for mixed active descendants? Would recent changes, stale-work detection or a last-seen revision improve recovery without attention fatigue?
- Do instructions catch invalidated dependencies reliably? Is a separate deadline extension useful without building a calendar? Do real examples justify an extension-composition helper or more compatibility machinery?
- Would a local read-only menu bar view be useful? What would it need from the public interface that the standalone CLI cannot provide?
