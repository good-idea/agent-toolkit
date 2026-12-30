---
name: request-agent-review
description: Perform a read-only agent review of a branch or PR. Use the checkout’s review workflow or a fallback when absent. For human review in Lumiere, use request-user-review.
---

# Request an agent review

Establish the exact target (checkout, base, tip or working diff including relevant
untracked files). Find the review entry point in the checkout's instructions
before consuming author explanations. Follow its scope, order, child passes and
reporting rules. A self-reference or general principles alone aren't a
procedure. Use compatible fallback steps only for uncovered needs; never
repeat a project pass or overrule a deliberately narrower scope. A missing
prerequisite isn't permission to skip a required pass. Report limits.

For authorized independent delegation, use the advertised `select-model` and
a fresh read-only worker. Pass the target, local workflow path, applicable
constraints and authority limits without biasing a blind inspection. Use
`orchestrate` for coordinated assignments. If independence is required but
unavailable, disclose it; never present self-review as independent. No edits,
index changes or publication.

## Fallback for missing review steps

Review the branch in three passes. Keep the first pass independent of written claims.

1. Determine the comparison base from the request or repository context. Prefer the PR base when known; otherwise use the repository's normal integration branch. State the chosen base and review scope, including relevant uncommitted changes. Inspect the diff and related code needed to understand the implementation. Do not read the PR description or documentation content yet. Explain implemented behavior, key design choices, and significant data or control flows from code evidence. When a flow crosses modules or services, draw a compact ASCII diagram of the relevant nodes and directed connections. Number the connections and give a short file-and-line reference for each number. For stacked PRs, diagram the new layer and identify reused base components without re-reviewing them; omit the diagram when the flow is simple. For example, `CLI --1--> parser --2--> validator` needs one source reference per arrow.
2. After recording the code-based understanding, read changed or relevant documentation and the PR description, if available. Compare each substantive claim with the implementation. Report mismatches, missing explanations, and claims that cannot be verified. If no PR description exists or cannot be accessed, say so and continue.
3. Investigate plausible defects and improvements. Trace affected callers and edge cases; run focused checks when useful and practical. Assess readability and repeated patterns separately from blockers. Report findings ordered by severity, with file and line references, concrete trigger, observed or likely consequence, and a suggested fix. Distinguish verified bugs from risks or suggestions. Do not invent findings to fill a category.

Present the code-based feature/design explanation before documentation alignment and findings. Keep the review read-only unless the user separately asks for changes. State material limits of the review, such as unavailable PR text or checks that could not run.
