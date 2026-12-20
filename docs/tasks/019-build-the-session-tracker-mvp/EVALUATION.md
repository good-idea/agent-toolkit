# Session Tracker MVP evaluation

After [the MVP](TASK.md), create a separate usage-review task. Sample a parallel batch, sequential patches sharing a branch and a session interrupted by tangents or compaction. Include failures and sessions where the tracker was eligible but unused. Label controlled trials separately.

## What to learn

- **Recovery:** From the snapshot alone, can a reader name the focus, next authorized action, blockers and parked threads? Compare with the conversation. Did the agent return to the original thread without prompting?
- **Statechart:** Count observed transitions, retries, reopenings and exceptions. Which events trigger them? Where do permission, dependencies or verification act as guards? Can a patch be blocked and under review at once? Which states belong to a thread, batch or patch?
- **Review:** Can two patches on one branch be reviewed independently? What happens to approval after an amendment, rebase or shared follow-up? Can a reviewer recover the exact diff after a window disappears?
- **Orchestrator judgment:** Compare the original review choice, grouping and brief reason with what happened. How often did the user ask for smaller ranges, combine reviews or want to see a patch the agent skipped? Did a supposedly independent patch need a companion to work or revert safely? Sample agent-only patches for missed issues, not just explicit complaints. Which repeated mistakes, if any, justify a rubric?
- **Batch progress and handoff:** Which stops were true stalls, and which stopped prematurely despite permitted runnable work? Compare the agreed end condition and boundaries with the remaining work, including independent follow-on review and fixes. Did a review blocker remain scoped rather than halt independent work? Was each human handoff actionable, with one concrete action, an exact target or choices and consequences, and what it unlocks? Distinguish blocked review preparation, an open review and actual human action; check whether a constraint stop gave an exact resume action rather than falsely claiming to await a person.
- **Fidelity:** Compare recorded events with sampled dispatches, reviews and decisions. Count missing or late updates, stale statuses and manual corrections. Check whether the last recorded transition agrees with the snapshot.
- **Context:** Which repeated notes suggest a missing field? Do Markdown anchors still resolve after edits? Was the extra file worth maintaining? Did status requests require reading long notes or transcripts?
- **Cost and scope:** Did ordinary sessions or children receive tracker instructions? How many extra operations did tracking require per patch? Did it save reconstruction work?

Use the snapshot for current state, local events for sequence and targeted transcript excerpts for intent or missing events. Keep raw artifacts private. Report sample sizes and anonymized examples, not just a proposed happy path.

Recommend the smallest supported next step: adjust instructions, change fields, add validation or prototype a statechart. Before enforcing transitions, replay observed paths including exceptions and identify any legitimate work the rules would reject.
