# `/usage` — provider usage overlay

Shows plan limits, rate-limit windows, and credit balances for every model
provider pi is currently authorized for, in a centered bordered overlay. Each
provider loads independently and shows its own spinner until it resolves. `esc`
(or `enter` / `q`) closes.

Load this extension through the toolkit package, or use `pi -e ./packages/pi-cli/usage/extensions/index.ts` for standalone use.

## Layout

```
src/core/   provider-agnostic: types, discovery, collection, formatting, http
src/providers/  one file per provider + the adapter registry
src/ui/     rendering of the normalized report
extensions/index.ts /usage command + overlay wiring
```

The core never references a provider by name. It enumerates providers from
`ctx.modelRegistry`, keeps the ones with configured auth, resolves each
credential, and hands the matching adapter a `UsageContext`. Providers with no
adapter are still listed as "unsupported" with a manual check URL from
`src/providers/index.ts` — silence would hide gaps.

## Adding a provider

Create `src/providers/<id>.ts` exporting a `UsageAdapter`:

```ts
export const myAdapter: UsageAdapter = {
  providerIds: ["my-provider"],       // pi provider ids
  fallbackUrl: "https://…/usage",     // manual check page
  async detect(ctx) { … },            // optional: credentials pi doesn't own
  async fetch(ctx) {
    const response = await ctx.http("https://…", { headers: { … } });
    if (!response.ok) return { status: "error", error: describeHttpError(response) };
    return { status: "ok", plan: "…", windows: [{ label: "Weekly", percent: 12, resetsAt: … }] };
  },
};
```

Then add it to `adapters` in `src/providers/index.ts`. Nothing else changes.

`ctx` gives you the credential pi resolved (`ctx.auth`), the raw `auth.json`
entry (`ctx.credential`, for extras like `accountId`), an abort signal, a
non-throwing JSON `http()` helper, and `exec()` for CLI-based credentials.

## Local dev

pi provides `@earendil-works/pi-*` at runtime, so no `node_modules` is needed
here. To typecheck or run a module outside pi, link them temporarily:

```bash
PI=$(dirname "$(dirname "$(readlink -f "$(which pi)")")")/lib/node_modules/@earendil-works/pi-coding-agent
mkdir -p node_modules/@earendil-works
ln -sfn "$PI" node_modules/@earendil-works/pi-coding-agent
ln -sfn "$PI/node_modules/@earendil-works/pi-tui" node_modules/@earendil-works/pi-tui
```

## Provider notes

| Provider        | Source                                                                 | Notes                                                                                                                                                                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `openai-codex`  | `GET https://chatgpt.com/backend-api/wham/usage`                       | Needs the OAuth access token, `ChatGPT-Account-Id`, and `User-Agent: codex-cli` — the same request the Codex CLI makes. Use `/wham/usage`, **not** `/codex/usage`: the newer path plus a `codex_cli_rs` user agent is what Cloudflare's WAF challenges (403 + HTML). `/codex/usage` remains a fallback if the wham route disappears. |
| `anthropic`     | `GET https://api.anthropic.com/api/oauth/usage` + `/api/oauth/profile` | Subscription (OAuth) only. Plain API keys have no usage endpoint — usage reporting requires an Admin key — so it degrades to the console link.                                                                                                                                                                                       |
| `claude-bridge` | same Anthropic OAuth endpoints                                         | Credentials come from the Claude Code CLI (macOS keychain `Claude Code-credentials`, else `~/.claude/.credentials.json`), because the bridge doesn't store them in pi.                                                                                                                                                               |

OpenCode Zen intentionally has no adapter because its API does not expose balance or spend to API keys. Authorized `opencode` / `opencode-go` providers appear as an unsupported fallback row linking to `https://opencode.ai/workspace`.
