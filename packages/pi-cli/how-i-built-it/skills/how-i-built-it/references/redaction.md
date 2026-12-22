# Redaction patterns

The cleaner is deterministic and conservative — false positives are cheaper than false negatives. Everything redacted is logged in `REVIEW.md` so you can verify nothing legitimate got hidden.

## Pattern list

| Name              | What it catches                                               | Replacement                |
| ----------------- | ------------------------------------------------------------- | -------------------------- |
| `github_token`    | `ghp_…`, `gho_…`, `ghu_…`, `ghs_…`, `ghr_…`, `github_pat_…`   | `[REDACTED:github_token]`  |
| `aws_access_key`  | `AKIA…` / `ASIA…` (16 chars)                                  | `[REDACTED:aws_key]`       |
| `openai_key`      | `sk-…` / `sk-proj-…`                                          | `[REDACTED:openai_key]`    |
| `anthropic_key`   | `sk-ant-…`                                                    | `[REDACTED:anthropic_key]` |
| `bearer`          | `Bearer <token>` headers                                      | `Bearer [REDACTED:bearer]` |
| `kv_secret`       | `API_KEY=…`, `password: …`, `SECRET_TOKEN=…` (12+ char value) | `KEY=[REDACTED:key]`       |
| `url_basic_auth`  | `https://user:password@host`                                  | password component blanked |
| `url_token_query` | `?token=…`, `?api_key=…`, `&access_token=…`                   | value blanked              |

## Sensitive paths

Any tool result whose target path matches gets its body fully replaced with `[REDACTED: sensitive file]`:

- `.env`, `.env.*`
- `*secret*` (case-insensitive)
- `*credentials*`
- `*.pem`, `*.key`
- `id_rsa*`

## Adding patterns

Edit `scripts/clean_session.py`, append to `REDACTION_PATTERNS`. Then re-run `/skill:how-i-built-it summarize <slug>` to re-clean every captured session in a slug.

## Things this does NOT catch

- Generic high-entropy strings without an obvious key= prefix
- Internal hostnames or private URLs without auth components
- PII in free text (names, emails)

For these, rely on the `REVIEW.md` long-line flags and a manual scan before publishing. That's the tradeoff that keeps the cleaner deterministic.
