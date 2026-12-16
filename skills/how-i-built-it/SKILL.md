---
name: how-i-built-it
description: Build "how I built it" blog posts from one or more pi sessions. Captures sessions across multiple invocations, deterministically cleans transcripts (with secret redaction), produces meeting-style minutes, and drafts a collaborator/editor agent analysis. Use when the user wants to write up, share, or reflect on something they built with AI assistance — especially across multiple sessions.
metadata:
  short-description: Multi-session blog-post scaffolding with cleaned transcripts and editor analysis
---

# How I Built It

Helps the user turn one or more pi sessions into a structured "how I built it" blog post draft. The user writes the prose; this skill provides cleaned raw materials and an opinionated collaborator/editor analysis to point at the moments worth writing about.

Drafts live in: `~/journal/how-i-built-it/<slug>/`

```
<slug>/
├── post.md                 # boilerplate template — user fills in
├── manifest.json           # tracked sessions + status
├── sessions/
│   ├── <session-id>.cleaned.md   # readable transcript (tool calls compacted)
│   ├── <session-id>.minutes.md   # bullet-form "meeting minutes"
│   └── REVIEW.md                  # redaction + long-line flags to eyeball
└── artifacts/
    └── AGENT_ANALYSIS.md   # collaborator+editor's take (generated)
```

## Subcommands

Invoke as `/skill:how-i-built-it <subcommand> [args]`.

### `capture <slug> [--session latest|<id-or-partial>] [--cwd <path>]`

Run `scripts/capture.py <slug> [...]`. Do not reimplement inline. The script is idempotent: re-running with the same slug + session replaces the cleaned transcript, minutes, REVIEW.md section, and manifest entry rather than duplicating them.

- Defaults: `--session latest`, `--cwd $PWD`, `--root ~/journal/how-i-built-it/`.
- Auto-scaffolds the slug folder, `post.md` (from `assets/post-template.md`), and `manifest.json` on first run.
- Prints a JSON summary including `manifest_action` (`added` | `updated`) and the redaction count.

### `summarize <slug>`

Re-run the deterministic cleaner over every session listed in the manifest. Idempotent. Useful after editing redaction patterns or pulling in updates.

### `outline <slug>`

Read every `sessions/*.minutes.md` and `sessions/*.cleaned.md` for the slug, then **write `artifacts/AGENT_ANALYSIS.md`** in a collaborator-and-editor voice. This is the core authored-by-AI artifact. See [Voice & shape of AGENT_ANALYSIS.md](#voice--shape-of-agent_analysismd) below — follow it strictly.

### `list`

Run `scripts/list_slugs.py`. Prints a table: `slug | sessions | last captured | analysis | status`. Do not reimplement inline — always call the script so output is deterministic across runs.

### `status <slug>`

Run `scripts/status.py <slug>`. Prints manifest summary plus a checklist (sessions captured, cleaned, minutes, REVIEW reviewed, AGENT_ANALYSIS generated, post.md edited beyond template). Do not reimplement inline.

## Voice & shape of `AGENT_ANALYSIS.md`

This is the only place the agent expresses opinion. The cleaned transcript and minutes are deterministic and neutral; the analysis is where the "collaborator who was there + editor pointing at the good stuff" voice lives.

Tone: first-person plural where natural ("we tried…", "we hit…"), confident but not flattering, willing to call out dead-ends and bad assumptions. **Working with the garage door open.**

Structure (use these exact H2s):

```markdown
# Agent analysis: <slug>

## TL;DR for the post

2–4 sentences. What this build was actually about — not what was asked for, what it became.

## The arc

A short narrative (5–10 sentences) of how the work moved from initial framing to final outcome. Name the pivots.

## Moments worth writing about

Bulleted list. Each item: a concrete moment + why it matters + a `sessions/<id>.minutes.md` reference (line range or quoted excerpt). Lean toward:

- bad assumptions that got corrected
- ideas that came up mid-stream and changed direction
- back-and-forth that produced a better answer than either side started with
- a moment the user pushed back and was right
- a moment the agent pushed back and was right

## How the final differed from the initial ask

Quote the first user message (or paraphrase if long) and the actual outcome. Name the delta and why it happened.

## Prompts/asks that worked

2–5 short examples of user prompts that meaningfully unblocked progress. Quote them.

## Open threads

Things still unresolved, half-explored, or worth a follow-up post.

## Suggested post angle

One paragraph. If the user wrote this up as a single post, what's the spine? Offer one strong angle, not three.
```

Source material rules:

- Cite specific sessions by id and bullet/line where possible.
- Do not invent quotes — pull from `*.minutes.md` or `*.cleaned.md`.
- Skip flattery. Skip hedging. If something didn't go well, say so.

## Session metadata

`scripts/clean_session.py` extracts a session-level `meta` block (model(s) used, cost in USD, total tokens, message counts, started/ended timestamps) by aggregating `usage.cost` and `usage.totalTokens` across every assistant message plus all `model_change` records. The meta block is:

- shown as a 3-line summary in both the cleaned transcript and minutes headers
- written into each session entry in `manifest.json` (`models`, `tokens_total`, `cost_usd_total`, `started_at`, `ended_at`, `messages`)
- echoed in the JSON output of `capture.py` for one-glance confirmation

## Cleaning & redaction (handled by `scripts/clean_session.py`)

Deterministic, no model involvement. See [references/redaction.md](references/redaction.md) for the full pattern list and rationale.

Cleaned transcript rules:

- Drop: `thinking` blocks, `model_change`, `thinking_level_change`, `session` records.
- Keep: user `text`, assistant `text` verbatim (post-redaction).
- Tool calls collapse to one-liners (`→ read(path)`, `→ bash("cmd")`, `→ edit(path)`) followed by the **first 10 lines** of the result, fenced. Errors always shown in full.
- Any `read`/`bash cat` of a path matching `.env*`, `*secret*`, `*.pem`, `*.key`, `id_rsa*` → result body fully redacted to `[REDACTED: sensitive file]`.

Minutes rules (`*.minutes.md`):

- Bullet per turn. Format:
  - `- **User:** <first ~200 chars, ellipsized>`
  - `- **Agent:** <text summary or "ran <N> tool calls: read, bash, edit">`
- No interpretation. Mechanical record. Think meeting minutes.

`REVIEW.md`:

- Lists every redaction match with line + pattern name.
- Lists any cleaned-transcript line longer than 500 chars (likely paste — eyeball before publishing).
- Header: `Reviewed: [ ]` — user ticks when done.

## Workflow the agent should follow

When the user invokes a subcommand:

1. Always start by `read`ing the affected files (manifest, existing post.md, REVIEW.md) before writing.
2. For `outline`: read **every** `sessions/*.minutes.md` first, then sample `sessions/*.cleaned.md` only as needed to verify quotes.
3. After writing, print a short summary of what changed and what the user should look at next (typically: review REVIEW.md, then read AGENT_ANALYSIS.md, then start filling post.md).
4. Never edit `post.md` after initial scaffolding — that's the user's space.

## Setup

No setup. Python 3 stdlib only. Scripts are executable.
