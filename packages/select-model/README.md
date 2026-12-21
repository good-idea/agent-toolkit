# Select model

This Pi package supplies the `select-model` skill, `list_available_models` and `set_model_tier` tools, and `/list-available-models` and `/model-tier <provider/model-id> <tier>` commands. The root package manifest explicitly loads this package's extension entry and skills alongside the other toolkit resources. This package can also be loaded as a Pi package on its own.

Only live models in both the session scope and authenticated registry are listed, sorted and deduplicated. Each result has an exact `id` and a `tier` or `null`; tiers do not grant scope, credentials, or permission to use a model. The guard checks the exact requested ID for Squire's `delegate`, `delegation_resume` and `delegation_fork` tool calls. It does not police manual slash commands, internal overrides or tier-use approval.

Reuse the model list from the current session for dispatches, retries, resumes, and forks. Refresh it only if dispatch rejects a previously listed ID as invalid or unavailable. The dispatch guard still checks live eligibility on every call.

Tiers are read fresh from the global `settings.json` under Pi's `getAgentDir()` (including `PI_CODING_AGENT_DIR`). Project settings are ignored. Example:

```json
{
  "selectModel": {
    "tiers": {
      "openai-codex/gpt-6-luna": "fast",
      "openai-codex/gpt-6.1-terra": "balanced",
      "openai-codex/gpt-6.1-sol": "flagship",
      "openai-codex/gpt-6-astra": "mega"
    }
  }
}
```

Unknown exact IDs are `null`; names and versions are never inferred. The setter requires interactive confirmation showing the path and old/new mapping, detects changes to that mapping while confirmation is pending, and preserves unrelated settings. Malformed settings are refused. The setter uses the same `proper-lockfile` path and options as Pi, re-reads under lock, and atomically replaces the file. Pi's own writer reads before locking when the file does not yet exist, so a simultaneous first creation by Pi cannot be fully coordinated. Non-cooperating writers are also outside the lock's guarantees. Assignment is not permission to use a model; the skill's separate per-assignment approval rule applies.

See [questions to explore](docs/QUESTIONS.md) for future learning from use.
