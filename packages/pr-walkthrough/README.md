# PR walkthrough

A Pi skill and dependency-free static renderer for orienting a reviewer to a PR. It loads automatically through the toolkit's root Pi manifest when this repository is installed; run `/reload` after updating. For standalone use without the toolkit, run `pi install ./packages/pr-walkthrough` from the repository root. Use one installation mechanism, not both. It adds a skill, not an extension. Node 20+ is needed to generate; the output is a single offline HTML file, openable with `file://`.

Run standalone tests: `node --test packages/pr-walkthrough/test/*.test.mjs` (or `npm test` in this directory). These tests are not part of the root Vitest suite.

## Data and commands

Use one or more views; system overview, data flow, code dependencies, and user actions are optional defaults, not mandatory filler. Nodes are laid out in order, three per row; edges use row gutters and an outside lane. Keep node summaries short: longer explanations belong in the view summary or node details. For the overview, describe stable system concepts in the view summary, independently of the PR. Every view has a nonempty guided tour. Link labels can contain file paths or comment authors; details contain plain text, including relevant evidence and untrusted comments. The document `summary`, `baseRef`, and `headRef`, and each view's `summary`, are optional strings. Only absolute HTTP(S) links are allowed; output text is never interpreted as HTML. Do not put secrets into a shareable file.

```json
{
  "title": "Example change",
  "summary": "What the change does",
  "baseRef": "main",
  "headRef": "feature",
  "views": [{
    "id": "flow",
    "label": "Data flow",
    "summary": "From request to result",
    "nodes": [
      {
        "id": "input",
        "title": "Input",
        "summary": "Accepts a request.",
        "details": ["Evidence: src/input.js"],
        "links": [
          { "label": "Changed input", "url": "https://github.com/example/repo/pull/1/files" }
        ]
      },
      { "id": "output", "title": "Output", "summary": "Renders the result." }
    ],
    "edges": [{ "source": "input", "target": "output", "label": "produces" }],
    "tour": [
      { "nodeId": "input", "body": "Start at the entry point." },
      { "nodeId": "output", "body": "Then inspect the result." }
    ]
  }]
}
```

From the repository root (replace `data.json` with your input):

```bash
node packages/pr-walkthrough/skills/pr-walkthrough/tool.mjs validate data.json
node packages/pr-walkthrough/skills/pr-walkthrough/tool.mjs generate data.json walkthrough.html
node packages/pr-walkthrough/skills/pr-walkthrough/tool.mjs anchor https://github.com/owner/repo/pull/123 src/file.js R 42
```

Generation fails rather than overwriting an existing output. Validation checks structure, references, and URL schemes, not factual correctness or whether links/line numbers exist. The viewer provides keyboard-accessible nodes, search, tour navigation, zoom buttons, and pointer panning. Use arrow keys on the focused canvas to pan; outside controls, left/right or p/n navigate the tour, and / focuses search. Links open externally only when clicked. There are no runtime network dependencies; this does not make untrusted URLs safe to visit.

## Attribution

Workflow adapted from Warp's [pr-walkthrough skill](https://github.com/warpdotdev/common-skills/tree/main/.agents/skills/pr-walkthrough), copyright (c) 2026 Denver Technologies, Inc., MIT licensed; see [UPSTREAM-LICENSE](UPSTREAM-LICENSE). The renderer is a fresh implementation and does not require Warp branding, D3, or publishing services.

For an optional real Chrome smoke test, run `node packages/pr-walkthrough/test/browser-smoke.mjs` with Node 22+; set `CHROME` to the browser executable if it is not at the default macOS path. This opens a temporary local file in headless Chrome and cleans up its temporary profile.
