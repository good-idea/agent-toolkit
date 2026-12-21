---
name: request-agent-review
description: Perform a read-only agent review of a branch or PR. Inspect the code first, check documentation and PR claims, then report defects. For human review in Lumiere, use request-user-review.
---

# Request an agent review

Review the branch in three passes. Keep the first pass independent of written claims.

1. Determine the comparison base from the request or repository context. Prefer the PR base when known; otherwise use the repository's normal integration branch. State the chosen base and review scope, including relevant uncommitted changes. Inspect the diff and related code needed to understand the implementation. Do not read the PR description or documentation content yet. Explain implemented behavior, key design choices, and significant data or control flows from code evidence. When a flow crosses modules or services, draw a compact ASCII diagram of the relevant nodes and directed connections. Number the connections and give a short file-and-line reference for each number. For stacked PRs, diagram the new layer and identify reused base components without re-reviewing them; omit the diagram when the flow is simple. For example, `CLI --1--> parser --2--> validator` needs one source reference per arrow.
2. After recording the code-based understanding, read changed or relevant documentation and the PR description, if available. Compare each substantive claim with the implementation. Report mismatches, missing explanations, and claims that cannot be verified. If no PR description exists or cannot be accessed, say so and continue.
3. Investigate plausible defects and improvements. Trace affected callers and edge cases; run focused checks when useful and practical. Report findings ordered by severity, with file and line references, concrete trigger, observed or likely consequence, and a suggested fix. Distinguish verified bugs from risks or suggestions. Do not invent findings to fill a category.

Present the code-based feature/design explanation before documentation alignment and findings. Keep the review read-only unless the user separately asks for changes. State material limits of the review, such as unavailable PR text or checks that could not run.
