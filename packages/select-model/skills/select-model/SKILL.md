---
name: select-model
description: Choose a scoped model and obtain any required approval for sub-agent work. Load when first needed or if these instructions are no longer in context, not before every dispatch.
---

# Select model

Choose the lowest capability tier comfortably fitting the work. Reuse these instructions while they remain in context; don't reread the skill for subsequent dispatches.

Call `list_available_models` when you first need model selection and don't already have its result from this session. Reuse that result for dispatches, retries, resumes, and forks. Refresh it only if dispatch rejects a previously listed ID as invalid or unavailable. Pass an exact returned ID as `model` to `delegate`, `delegation_resume` and `delegation_fork`; never rely on defaults or inheritance. If the list is empty or unavailable, ask the user; never substitute a broader list.

Never infer tiers from names. If a tier is unknown, ask the user and offer to save it using `set_model_tier`. Use the confirmed tier without relisting.

- **Fast:** bounded lookups, mechanical work, and implementation with reliable deterministic checks.
- **Balanced:** most implementation and investigation; the default.
- **Flagship:** architecture, ambiguity, and critical review.
- **Mega:** exceptional complexity where flagship is insufficient.

Prefer Fast for work with a reliable, deterministic feedback loop—such as tests that clearly establish success—even if it takes several attempts. Escalate when progress stalls or the acceptance criteria themselves require judgment.

Match judgment, not input size. Prefer the same provider unless requested otherwise or another is a better fit. On rate limits or failure, try an equivalent tier from another provider; do not silently downgrade.

Ask before Flagship, Mega, or xhigh for each assignment. Assigning a tier does not approve use. Do not launch an agent whose configuration overrides the requested model; ask the user instead.
