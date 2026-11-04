---
name: select-model
description: Required before every sub-agent launch or model switch, including explicit delegation requests; choose an appropriate model and obtain required approval.
---

# Select model

Choose the lowest capability tier comfortably fitting the work. Use `list_available_models` for live scoped, authenticated exact IDs and configured tiers; never infer tiers from names. If a tier is unknown, ask the user and offer to save it using `set_model_tier`. If the list is empty or unavailable, ask the user; never substitute a broader list. Recheck before dispatch, retries, and resumes, and explicitly pass an exact returned ID.

- **Fast:** bounded lookups, mechanical work, and implementation with reliable deterministic checks.
- **Balanced:** most implementation and investigation; the default.
- **Flagship:** architecture, ambiguity, and critical review.
- **Mega:** exceptional complexity where flagship is insufficient.

Prefer Fast for work with a reliable, deterministic feedback loop—such as tests that clearly establish success—even if it takes several attempts. Escalate when progress stalls or the acceptance criteria themselves require judgment.

Match judgment, not input size. Prefer the same provider unless requested otherwise or another is a better fit. On rate limits or failure, try an equivalent tier from another provider; do not silently downgrade.

Ask before Flagship, Mega, or xhigh for each assignment. Assigning a tier does not approve use. Do not launch an agent whose configuration overrides the requested model; ask the user instead.
