#!/usr/bin/env python3
"""
Capture (or re-capture) a pi session into a how-i-built-it slug folder.

Idempotent: running this multiple times with the same slug + session
replaces the earlier cleaned transcript, minutes, REVIEW.md section,
and manifest entry rather than duplicating them.

Usage:
  capture.py <slug> [--session latest|<id-or-partial>] [--cwd <path>] [--root <root>]

Defaults:
  --session latest        latest .jsonl in the encoded session dir for --cwd
  --cwd <PWD>             current working directory
  --root ~/journal/how-i-built-it/
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
CLEANER = SKILL_DIR / "scripts" / "clean_session.py"
POST_TEMPLATE = SKILL_DIR / "assets" / "post-template.md"
MANIFEST_TEMPLATE = SKILL_DIR / "assets" / "manifest-template.json"

DEFAULT_ROOT = Path("~/journal/how-i-built-it").expanduser()
SESSIONS_ROOT = Path("~/.pi/agent/sessions").expanduser()


def encode_cwd(cwd: Path) -> str:
    """Match pi's session-dir encoding: leading '--', '/' -> '-', trailing '--'."""
    s = str(cwd).strip("/")
    return f"--{s.replace('/', '-')}--"


def find_latest_session(cwd: Path) -> Path:
    """Most recently *modified* session for cwd.

    We sort by mtime, not filename: filenames encode the session *start*
    time, so a session started earlier but still being appended to is the
    one the user is currently in.
    """
    enc = encode_cwd(cwd)
    sdir = SESSIONS_ROOT / enc
    if not sdir.is_dir():
        sys.exit(f"no session dir for cwd: {cwd} (looked in {sdir})")
    candidates = list(sdir.glob("*.jsonl"))
    if not candidates:
        sys.exit(f"no .jsonl sessions in {sdir}")
    candidates.sort(key=lambda p: p.stat().st_mtime)
    return candidates[-1]


def find_session_by_id(needle: str) -> Path:
    matches = list(SESSIONS_ROOT.rglob(f"*{needle}*.jsonl"))
    if not matches:
        sys.exit(f"no session matched: {needle}")
    if len(matches) > 1:
        msg = [f"multiple sessions matched '{needle}':"]
        for m in matches:
            msg.append(f"  {m}")
        sys.exit("\n".join(msg))
    return matches[0]


def resolve_session(spec: str, cwd: Path) -> Path:
    if spec == "latest":
        return find_latest_session(cwd)
    return find_session_by_id(spec)


def session_id_from_jsonl(jsonl: Path) -> str:
    """Read the session record at the head of the file; fall back to filename."""
    try:
        with jsonl.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                rec = json.loads(line)
                if rec.get("type") == "session" and rec.get("id"):
                    return rec["id"]
                break
    except (OSError, json.JSONDecodeError):
        pass
    m = re.search(r"_([0-9a-f-]{36})\.jsonl$", jsonl.name)
    return m.group(1) if m else jsonl.stem


def scaffold_slug(slug_dir: Path, slug: str) -> bool:
    """Create slug folder + post.md + manifest.json from templates if missing.

    Returns True if anything was scaffolded (slug is new).
    """
    new = not slug_dir.exists()
    (slug_dir / "sessions").mkdir(parents=True, exist_ok=True)
    (slug_dir / "artifacts").mkdir(parents=True, exist_ok=True)
    today = datetime.now(timezone.utc).date().isoformat()

    post = slug_dir / "post.md"
    if not post.exists():
        text = POST_TEMPLATE.read_text(encoding="utf-8")
        text = text.replace("{{slug}}", slug).replace("{{date}}", today)
        post.write_text(text, encoding="utf-8")
        new = True

    manifest = slug_dir / "manifest.json"
    if not manifest.exists():
        text = MANIFEST_TEMPLATE.read_text(encoding="utf-8")
        text = text.replace("{{slug}}", slug).replace("{{date}}", today)
        manifest.write_text(text, encoding="utf-8")
        new = True
    return new


def upsert_manifest_entry(manifest_path: Path, session_id: str,
                          jsonl_path: Path, now_iso: str,
                          meta: dict | None = None) -> str:
    """Replace an existing entry by id, or append. Returns 'added' or 'updated'."""
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    sessions = data.setdefault("sessions", [])
    entry: dict = {
        "id": session_id,
        "path": str(jsonl_path),
        "captured_at": now_iso,
        "cleaned": f"sessions/{session_id}.cleaned.md",
        "minutes": f"sessions/{session_id}.minutes.md",
    }
    if meta:
        entry["started_at"] = meta.get("started_at")
        entry["ended_at"] = meta.get("ended_at")
        entry["models"] = meta.get("models", [])
        entry["messages"] = meta.get("messages", {})
        entry["tokens_total"] = (meta.get("tokens") or {}).get("total", 0)
        entry["cost_usd_total"] = (meta.get("cost_usd") or {}).get("total", 0.0)
    action = "added"
    for i, s in enumerate(sessions):
        if s.get("id") == session_id:
            sessions[i] = entry
            action = "updated"
            break
    else:
        sessions.append(entry)
    data["updated"] = now_iso
    manifest_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return action


def main() -> int:
    ap = argparse.ArgumentParser(description="Capture a pi session into a how-i-built-it slug.")
    ap.add_argument("slug")
    ap.add_argument("--session", default="latest",
                    help="'latest' (default) or a session id / id prefix")
    ap.add_argument("--cwd", default=str(Path.cwd()),
                    help="cwd to look up the latest session for (default: $PWD)")
    ap.add_argument("--root", default=str(DEFAULT_ROOT),
                    help=f"drafts root (default: {DEFAULT_ROOT})")
    args = ap.parse_args()

    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,63}", args.slug):
        sys.exit("slug must be lowercase alnum + hyphens (1-64 chars)")

    cwd = Path(args.cwd).expanduser().resolve()
    root = Path(args.root).expanduser()
    slug_dir = root / args.slug

    jsonl = resolve_session(args.session, cwd)
    session_id = session_id_from_jsonl(jsonl)

    scaffolded = scaffold_slug(slug_dir, args.slug)

    # Run the deterministic cleaner. It is itself idempotent now (replaces
    # the per-session block in REVIEW.md; overwrites cleaned/minutes files).
    proc = subprocess.run(
        [sys.executable, str(CLEANER), str(jsonl), str(slug_dir)],
        capture_output=True, text=True,
    )
    if proc.returncode != 0:
        sys.stderr.write(proc.stderr)
        sys.exit(proc.returncode)
    cleaner_out = json.loads(proc.stdout)
    n_redactions = cleaner_out.get("redactions", 0)
    meta = cleaner_out.get("meta") or {}

    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    action = upsert_manifest_entry(slug_dir / "manifest.json", session_id,
                                    jsonl, now, meta=meta)

    summary = {
        "slug": args.slug,
        "slug_dir": str(slug_dir),
        "session_id": session_id,
        "session_jsonl": str(jsonl),
        "manifest_action": action,
        "scaffolded": scaffolded,
        "redactions": n_redactions,
        "models": meta.get("models", []),
        "cost_usd_total": (meta.get("cost_usd") or {}).get("total", 0.0),
        "tokens_total": (meta.get("tokens") or {}).get("total", 0),
        "cleaned": cleaner_out.get("cleaned"),
        "minutes": cleaner_out.get("minutes"),
        "review": cleaner_out.get("review"),
    }
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
