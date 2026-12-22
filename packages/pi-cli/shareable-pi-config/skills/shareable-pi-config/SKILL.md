---
name: shareable-pi-config
description: Choose where to edit custom Pi configuration. Use when creating or changing shareable Pi agents, prompts, skills, extensions, or other custom configuration.
---

# Shareable Pi configuration

Use the agent-toolkit repository as the default home for shareable custom Pi configuration. Inspect its `AGENTS.md` and relevant Pi documentation before making changes, and register package resources in its root Pi manifest as appropriate.

For placement, package setup, and loading checks, follow the repository’s [canonical layout guide](../../../../../CONTRIBUTING.md#resource-and-project-layout).

Never put secrets, private data, or machine-specific data in the public toolkit repository. Review existing content before moving it there; stop and report sensitive content rather than publishing it.

Themes belong in `~/.dotfiles/pi/themes`. Third-party resources are managed independently; do not move or modify them as part of custom toolkit configuration unless explicitly requested. Keep personal settings, credentials, and runtime data outside the toolkit.
