#!/usr/bin/env python3
"""
Deterministically clean a pi session JSONL into:
  <out_dir>/sessions/<id>.cleaned.md   readable transcript, tool noise compacted
  <out_dir>/sessions/<id>.minutes.md   bullet-form meeting minutes
  <out_dir>/sessions/REVIEW.md         (appended) redactions + long-line flags

Usage:
  clean_session.py <session.jsonl> <slug-dir>

No third-party deps. Stdlib only.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

# ---------- redaction ----------

# Each pattern: (name, compiled regex, replacement). The captured group(s)
# preserve surrounding context so the redaction reads naturally.
REDACTION_PATTERNS = [
    ("github_token",
     re.compile(r'\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b'),
     '[REDACTED:github_token]'),
    ("aws_access_key",
     re.compile(r'\b(AKIA|ASIA)[0-9A-Z]{16}\b'),
     '[REDACTED:aws_key]'),
    ("openai_key",
     re.compile(r'\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}\b'),
     '[REDACTED:openai_key]'),
    ("anthropic_key",
     re.compile(r'\bsk-ant-[A-Za-z0-9_\-]{20,}\b'),
     '[REDACTED:anthropic_key]'),
    ("bearer",
     re.compile(r'(?i)\b(bearer)\s+[A-Za-z0-9._\-]{20,}'),
     r'\1 [REDACTED:bearer]'),
    ("kv_secret",
     # KEY=value or KEY: value patterns where KEY looks secrety. Value must
     # be at least 12 chars to dodge things like FOO=true. Stop at whitespace
     # or quote close.
     re.compile(
         r'(?i)\b((?:[A-Z0-9_]*?)?(?:api[_-]?key|secret|token|passwd|password|access[_-]?key|private[_-]?key)[A-Z0-9_]*)'
         r'\s*[:=]\s*["\']?([A-Za-z0-9._\-/+=]{12,})["\']?'
     ),
     lambda m: f'{m.group(1)}=[REDACTED:{m.group(1).lower()}]'),
    ("url_basic_auth",
     re.compile(r'(https?://)([^/\s:@]+):([^/\s@]+)@'),
     r'\1\2:[REDACTED:url_password]@'),
    ("url_token_query",
     re.compile(r'([?&](?:token|api[_-]?key|access[_-]?token|key)=)[^&\s"\']+'),
     r'\1[REDACTED:url_token]'),
]

SENSITIVE_PATH_RE = re.compile(
    r'(^|/)(\.env(\.[\w.-]+)?|.*secret.*|.*\.pem$|.*\.key$|id_rsa.*|.*credentials.*)$',
    re.IGNORECASE,
)

LONG_LINE_THRESHOLD = 500


def redact(text: str, hits: list[dict], session_id: str, where: str) -> str:
    """Apply all redaction patterns; record hits."""
    if not text:
        return text
    out = text
    for name, pat, repl in REDACTION_PATTERNS:
        def _record(m, _name=name):
            hits.append({
                "session": session_id,
                "where": where,
                "pattern": _name,
                "snippet": m.group(0)[:80],
            })
            return repl(m) if callable(repl) else m.expand(repl) if isinstance(repl, str) and '\\' in repl else repl
        # re.sub with a function always — handles both string and callable repls cleanly.
        def _sub(m, _name=name, _repl=repl):
            hits.append({
                "session": session_id,
                "where": where,
                "pattern": _name,
                "snippet": m.group(0)[:80],
            })
            if callable(_repl):
                return _repl(m)
            # support backrefs in string replacement
            return m.expand(_repl)
        out = pat.sub(_sub, out)
    return out


def is_sensitive_path(path: str | None) -> bool:
    if not path:
        return False
    return bool(SENSITIVE_PATH_RE.search(path))


# ---------- jsonl parsing ----------

def load_records(jsonl_path: Path) -> list[dict]:
    records = []
    with jsonl_path.open("r", encoding="utf-8") as fh:
        for i, line in enumerate(fh, 1):
            line = line.strip()
            if not line:
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError as e:
                print(f"warn: bad jsonl line {i}: {e}", file=sys.stderr)
    return records


def first_arg_preview(tool_name: str, tool_input: dict | None) -> str:
    """Compact one-liner argument summary."""
    if not isinstance(tool_input, dict):
        return ""
    # Common arg names across pi tools
    for key in ("path", "file_path", "command", "url", "query", "pattern"):
        if key in tool_input and isinstance(tool_input[key], str):
            v = tool_input[key]
            if len(v) > 120:
                v = v[:117] + "..."
            return f'{key}={json.dumps(v)}' if key in ("command", "query", "pattern") else v
    # fallback: show keys
    return ", ".join(sorted(tool_input.keys()))


def collect_meta(records: list[dict]) -> dict:
    """Aggregate cost, tokens, models, and timing across a session."""
    sess = next((r for r in records if r.get("type") == "session"), {})
    started = sess.get("timestamp")
    ended = started
    models_in_order: list[str] = []  # deduped, insertion-ordered

    def _note_model(name: str | None) -> None:
        if name and name not in models_in_order:
            models_in_order.append(name)

    # Pre-seed from model_change records so a model switch is captured even
    # if no assistant message followed it.
    for r in records:
        if r.get("type") == "model_change":
            _note_model(r.get("modelId"))

    cost_total = 0.0
    cost_breakdown = {"input": 0.0, "output": 0.0, "cacheRead": 0.0, "cacheWrite": 0.0}
    tokens_total = 0
    tokens_breakdown = {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0}
    assistant_msgs = 0
    user_msgs = 0

    for r in records:
        if r.get("type") != "message":
            continue
        ts = r.get("timestamp")
        if ts and (not ended or ts > ended):
            ended = ts
        msg = r.get("message", {}) or {}
        role = msg.get("role")
        if role == "user":
            user_msgs += 1
        elif role == "assistant":
            assistant_msgs += 1
            _note_model(msg.get("model"))
            usage = msg.get("usage") or {}
            tokens_total += int(usage.get("totalTokens") or 0)
            for k in tokens_breakdown:
                tokens_breakdown[k] += int(usage.get(k) or 0)
            cost = usage.get("cost") or {}
            cost_total += float(cost.get("total") or 0.0)
            for k in cost_breakdown:
                cost_breakdown[k] += float(cost.get(k) or 0.0)

    return {
        "started_at": started,
        "ended_at": ended,
        "models": models_in_order,
        "messages": {"user": user_msgs, "assistant": assistant_msgs},
        "tokens": {"total": tokens_total, **tokens_breakdown},
        "cost_usd": {"total": round(cost_total, 6),
                      **{k: round(v, 6) for k, v in cost_breakdown.items()}},
    }


def format_meta_lines(meta: dict) -> list[str]:
    """Human-readable summary lines for transcript / minutes headers."""
    cost = meta["cost_usd"]["total"]
    tokens = meta["tokens"]["total"]
    models = ", ".join(meta["models"]) or "unknown"
    msgs = meta["messages"]
    return [
        f"- Models: {models}",
        f"- Cost: ${cost:.4f} USD ({tokens:,} tokens)",
        f"- Turns: {msgs['user']} user / {msgs['assistant']} assistant",
    ]


def collect_tool_results(records: list[dict]) -> dict[str, dict]:
    """Map toolCallId -> {content_text, is_error}."""
    by_id: dict[str, dict] = {}
    for rec in records:
        if rec.get("type") != "message":
            continue
        msg = rec.get("message", {})
        if msg.get("role") != "toolResult":
            continue
        tc_id = msg.get("toolCallId")
        if not tc_id:
            continue
        text_parts = []
        for block in msg.get("content", []) or []:
            if isinstance(block, dict) and block.get("type") == "text":
                text_parts.append(block.get("text", ""))
        by_id[tc_id] = {
            "text": "\n".join(text_parts),
            "is_error": bool(msg.get("isError")),
        }
    return by_id


# ---------- rendering ----------

def render_cleaned(records: list[dict], session_id: str, hits: list[dict]) -> str:
    tool_results = collect_tool_results(records)
    seen_tool_ids: set[str] = set()
    out: list[str] = []

    # session header
    sess = next((r for r in records if r.get("type") == "session"), {})
    started = sess.get("timestamp") or "unknown"
    cwd = sess.get("cwd") or "unknown"
    meta = collect_meta(records)
    out.append(f"# Cleaned transcript — session `{session_id}`\n")
    out.append(f"- Started: {started}")
    out.append(f"- cwd: `{cwd}`")
    out.extend(format_meta_lines(meta))
    out.append("")

    for rec in records:
        if rec.get("type") != "message":
            continue
        msg = rec.get("message", {})
        role = msg.get("role")
        content = msg.get("content", []) or []

        if role == "user":
            text = "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
            text = redact(text, hits, session_id, "user")
            if text.strip():
                out.append("\n## 🧑 User\n")
                out.append(text.rstrip())

        elif role == "assistant":
            assistant_text_parts = []
            tool_lines = []
            for block in content:
                if not isinstance(block, dict):
                    continue
                btype = block.get("type")
                if btype == "thinking":
                    continue  # drop entirely
                if btype == "text":
                    assistant_text_parts.append(block.get("text", ""))
                elif btype == "toolCall":
                    tc_id = block.get("id") or block.get("toolCallId")
                    name = block.get("toolName") or block.get("name") or "tool"
                    tool_input = block.get("input") or block.get("arguments") or {}
                    arg_preview = first_arg_preview(name, tool_input)
                    line = f"→ **{name}**({arg_preview})"
                    # result
                    res = tool_results.get(tc_id) if tc_id else None
                    seen_tool_ids.add(tc_id or "")
                    if res:
                        res_text = res["text"]
                        # path-based sensitivity check
                        path_arg = tool_input.get("path") or tool_input.get("file_path") if isinstance(tool_input, dict) else None
                        if is_sensitive_path(path_arg):
                            hits.append({"session": session_id, "where": f"toolResult:{name}",
                                         "pattern": "sensitive_path", "snippet": path_arg or ""})
                            res_text = "[REDACTED: sensitive file]"
                        else:
                            res_text = redact(res_text, hits, session_id, f"toolResult:{name}")

                        if res["is_error"]:
                            tool_lines.append(line + "\n```\n" + res_text.rstrip() + "\n```")
                        else:
                            lines = res_text.splitlines()
                            head = "\n".join(lines[:10])
                            more = f"\n… ({len(lines) - 10} more lines)" if len(lines) > 10 else ""
                            if head.strip():
                                tool_lines.append(line + "\n```\n" + head + more + "\n```")
                            else:
                                tool_lines.append(line)
                    else:
                        tool_lines.append(line)

            assistant_text = "\n".join(assistant_text_parts).strip()
            if assistant_text or tool_lines:
                out.append("\n## 🤖 Agent\n")
                if assistant_text:
                    out.append(redact(assistant_text, hits, session_id, "assistant"))
                for tl in tool_lines:
                    out.append("")
                    out.append(tl)

        elif role == "toolResult":
            # already attached to assistant turns
            continue

    return "\n".join(out) + "\n"


def render_minutes(records: list[dict], session_id: str) -> str:
    sess = next((r for r in records if r.get("type") == "session"), {})
    meta = collect_meta(records)
    out: list[str] = [
        f"# Minutes — session `{session_id}`",
        f"- Started: {sess.get('timestamp', 'unknown')}",
        *format_meta_lines(meta),
        "",
    ]
    for rec in records:
        if rec.get("type") != "message":
            continue
        msg = rec.get("message", {})
        role = msg.get("role")
        content = msg.get("content", []) or []
        if role == "user":
            text = " ".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
            text = " ".join(text.split())
            if not text:
                continue
            preview = text if len(text) <= 200 else text[:197] + "..."
            out.append(f"- **User:** {preview}")
        elif role == "assistant":
            text_parts: list[str] = []
            tool_names: list[str] = []
            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    text_parts.append(block.get("text", ""))
                elif block.get("type") == "toolCall":
                    tool_names.append(block.get("toolName") or block.get("name") or "tool")
            text = " ".join(" ".join(text_parts).split())
            bits = []
            if text:
                preview = text if len(text) <= 200 else text[:197] + "..."
                bits.append(preview)
            if tool_names:
                # count by name
                from collections import Counter
                counts = Counter(tool_names)
                bits.append("ran " + ", ".join(f"{n}×{c}" if c > 1 else n for n, c in counts.items()))
            if bits:
                out.append(f"- **Agent:** " + " — ".join(bits))
    return "\n".join(out) + "\n"


REVIEW_HEADER = (
    "# REVIEW — eyeball before publishing\n\n"
    "Reviewed: [ ]\n\n"
    "Each section below is one captured session. Check redaction "
    "matches and any flagged long lines for accidental secrets, "
    "private URLs, or large pasted blobs.\n\n"
)


def _render_review_section(session_id: str, jsonl_path: Path,
                           hits: list[dict], cleaned_text: str) -> str:
    long_lines = []
    for i, line in enumerate(cleaned_text.splitlines(), 1):
        if len(line) > LONG_LINE_THRESHOLD:
            long_lines.append((i, len(line), line[:120]))

    parts = [
        f"## Session `{session_id}`\n",
        f"_Source: `{jsonl_path}`_  \n",
        f"_Captured: {datetime.now(timezone.utc).isoformat(timespec='seconds')}_\n\n",
    ]
    if hits:
        parts.append(f"### Redactions ({len(hits)})\n\n")
        for h in hits:
            parts.append(f"- `{h['pattern']}` in {h['where']}: `{h['snippet']}`\n")
        parts.append("\n")
    else:
        parts.append("### Redactions\n\nNone detected.\n\n")
    if long_lines:
        parts.append(f"### Long lines (> {LONG_LINE_THRESHOLD} chars) — {len(long_lines)}\n\n")
        for ln, length, preview in long_lines[:50]:
            parts.append(f"- line {ln} ({length} chars): `{preview}…`\n")
        if len(long_lines) > 50:
            parts.append(f"- … {len(long_lines) - 50} more\n")
        parts.append("\n")
    else:
        parts.append("### Long lines\n\nNone over threshold.\n\n")
    return "".join(parts)


def _split_review(text: str) -> tuple[str, list[tuple[str, str]]]:
    """Return (header, [(session_id, section_body), ...]).

    Sections are separated by lines containing only `---`. Each section is
    expected to start with `## Session \`<id>\``.
    """
    blocks = re.split(r"\n---\n+", text)
    if not blocks:
        return "", []
    header = blocks[0]
    sections: list[tuple[str, str]] = []
    for blk in blocks[1:]:
        m = re.search(r"^##\s+Session\s+`([^`]+)`", blk, re.MULTILINE)
        sid = m.group(1) if m else ""
        sections.append((sid, blk))
    return header, sections


def upsert_review(review_path: Path, session_id: str, jsonl_path: Path,
                  hits: list[dict], cleaned_text: str) -> int:
    """Idempotent: replace this session's block in REVIEW.md, or append it."""
    new_section = _render_review_section(session_id, jsonl_path, hits, cleaned_text)

    if review_path.exists():
        header, sections = _split_review(review_path.read_text(encoding="utf-8"))
        if not header.strip().startswith("# REVIEW"):
            header = REVIEW_HEADER
        replaced = False
        out_sections = []
        for sid, body in sections:
            if sid == session_id and not replaced:
                out_sections.append((session_id, new_section))
                replaced = True
            else:
                out_sections.append((sid, body))
        if not replaced:
            out_sections.append((session_id, new_section))
    else:
        header = REVIEW_HEADER
        out_sections = [(session_id, new_section)]

    parts = [header.rstrip() + "\n\n"]
    for _sid, body in out_sections:
        parts.append("---\n\n" + body.rstrip() + "\n\n")
    review_path.write_text("".join(parts), encoding="utf-8")
    return len(hits)


# ---------- main ----------

def main() -> int:
    if len(sys.argv) != 3:
        print("usage: clean_session.py <session.jsonl> <slug-dir>", file=sys.stderr)
        return 2
    jsonl_path = Path(sys.argv[1]).expanduser().resolve()
    slug_dir = Path(sys.argv[2]).expanduser().resolve()
    if not jsonl_path.exists():
        print(f"not found: {jsonl_path}", file=sys.stderr)
        return 1
    sessions_dir = slug_dir / "sessions"
    sessions_dir.mkdir(parents=True, exist_ok=True)

    records = load_records(jsonl_path)
    sess = next((r for r in records if r.get("type") == "session"), {})
    session_id = sess.get("id") or jsonl_path.stem.split("_", 1)[-1]

    hits: list[dict] = []
    cleaned = render_cleaned(records, session_id, hits)
    minutes = render_minutes(records, session_id)
    meta = collect_meta(records)

    cleaned_path = sessions_dir / f"{session_id}.cleaned.md"
    minutes_path = sessions_dir / f"{session_id}.minutes.md"
    review_path = sessions_dir / "REVIEW.md"

    cleaned_path.write_text(cleaned, encoding="utf-8")
    minutes_path.write_text(minutes, encoding="utf-8")
    n_hits = upsert_review(review_path, session_id, jsonl_path, hits, cleaned)

    print(json.dumps({
        "session_id": session_id,
        "cleaned": str(cleaned_path),
        "minutes": str(minutes_path),
        "review": str(review_path),
        "redactions": n_hits,
        "meta": meta,
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
