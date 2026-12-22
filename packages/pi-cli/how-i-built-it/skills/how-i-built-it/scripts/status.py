#!/usr/bin/env python3
"""
Print status for a single "how I built it" slug.

Shows manifest summary plus a checklist:
  cleaned, minutes, REVIEW reviewed, AGENT_ANALYSIS, post.md edited beyond template.

Usage:
  status.py <slug> [root]

Default root: ~/journal/how-i-built-it/
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

DEFAULT_ROOT = Path("~/journal/how-i-built-it").expanduser()
SKILL_DIR = Path(__file__).resolve().parent.parent
TEMPLATE_PATH = SKILL_DIR / "assets" / "post-template.md"


def _stripped_template_signature() -> str:
    """Hash of the template with substitution placeholders removed.

    We compare against the user's post.md after also stripping the
    {{slug}} / {{date}} substitutions so an unedited scaffold matches
    regardless of slug name or date.
    """
    if not TEMPLATE_PATH.exists():
        return ""
    text = TEMPLATE_PATH.read_text()
    text = re.sub(r"\{\{[^}]+\}\}", "", text)
    return hashlib.sha256(text.encode()).hexdigest()


def _post_signature(post_path: Path) -> str:
    text = post_path.read_text()
    # Strip the substituted slug/title and date headers so any unedited scaffold
    # produces the same hash as the template.
    text = re.sub(r"^title:.*$", "title:", text, count=1, flags=re.MULTILINE)
    text = re.sub(r"^date:.*$", "date:", text, count=1, flags=re.MULTILINE)
    text = re.sub(r"^# .+$", "#", text, count=1, flags=re.MULTILINE)
    return hashlib.sha256(text.encode()).hexdigest()


def _post_edited_beyond_template(post_path: Path) -> bool:
    """Heuristic: did the user actually fill in any of the section bodies?

    The template's section bodies are italicized prompts (`_..._`). If any
    non-italic, non-empty paragraph appears under one of the four H2 sections,
    we treat that as edited.
    """
    if not post_path.exists():
        return False
    text = post_path.read_text()
    # Drop frontmatter
    text = re.sub(r"^---\n.*?\n---\n", "", text, count=1, flags=re.DOTALL)
    sections = re.split(r"^## ", text, flags=re.MULTILINE)[1:]
    for section in sections:
        # body = everything after the first newline
        body_lines = section.split("\n", 1)[1].splitlines() if "\n" in section else []
        for line in body_lines:
            s = line.strip()
            if not s:
                continue
            if s.startswith("_") and s.endswith("_"):
                continue  # template placeholder
            if s.startswith("- See") or s.startswith("- Cleaned") or s.startswith("- Inspirations"):
                continue  # template list items
            if s in ("-", "- "):
                continue
            return True
    return False


def _review_marked(review_path: Path) -> bool:
    if not review_path.exists():
        return False
    for line in review_path.read_text().splitlines():
        if re.match(r"^\s*Reviewed:\s*\[\s*[xX]\s*\]", line):
            return True
    return False


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: status.py <slug> [root]", file=sys.stderr)
        return 2
    slug = sys.argv[1]
    root = Path(sys.argv[2]).expanduser() if len(sys.argv) > 2 else DEFAULT_ROOT
    slug_dir = root / slug
    if not slug_dir.is_dir():
        print(f"slug not found: {slug_dir}", file=sys.stderr)
        return 1

    manifest_path = slug_dir / "manifest.json"
    sessions_dir = slug_dir / "sessions"
    review_path = sessions_dir / "REVIEW.md"
    analysis_path = slug_dir / "artifacts" / "AGENT_ANALYSIS.md"
    post_path = slug_dir / "post.md"

    manifest: dict = {}
    if manifest_path.exists():
        try:
            manifest = json.loads(manifest_path.read_text())
        except json.JSONDecodeError as e:
            print(f"warn: bad manifest.json: {e}", file=sys.stderr)
    sessions = manifest.get("sessions", []) or []

    print(f"# {slug}")
    print(f"  path:    {slug_dir}")
    print(f"  status:  {manifest.get('status', '—')}")
    print(f"  created: {manifest.get('created', '—')}")
    print(f"  updated: {manifest.get('updated', '—')}")
    total_cost = sum(float(s.get("cost_usd_total") or 0) for s in sessions)
    total_tokens = sum(int(s.get("tokens_total") or 0) for s in sessions)
    print(f"  sessions: {len(sessions)}  total: ${total_cost:.4f} USD / {total_tokens:,} tokens")
    for s in sessions:
        sid = s.get("id", "?")
        captured = s.get("captured_at", "?")
        cleaned_ok = (sessions_dir / f"{sid}.cleaned.md").exists()
        minutes_ok = (sessions_dir / f"{sid}.minutes.md").exists()
        c = "✅" if cleaned_ok else "❌"
        m = "✅" if minutes_ok else "❌"
        cost = float(s.get("cost_usd_total") or 0)
        tokens = int(s.get("tokens_total") or 0)
        models = ", ".join(s.get("models", []) or []) or "—"
        print(f"    - {sid}")
        print(f"        captured: {captured}  cleaned={c} minutes={m}")
        print(f"        cost: ${cost:.4f}  tokens: {tokens:,}  models: {models}")

    # Checklist
    cleaned_all = all((sessions_dir / f"{s.get('id','?')}.cleaned.md").exists() for s in sessions) if sessions else False
    minutes_all = all((sessions_dir / f"{s.get('id','?')}.minutes.md").exists() for s in sessions) if sessions else False
    reviewed = _review_marked(review_path)
    has_analysis = analysis_path.exists()
    post_edited = _post_edited_beyond_template(post_path)

    print()
    print("Checklist:")
    print(f"  [{'x' if sessions else ' '}] sessions captured")
    print(f"  [{'x' if cleaned_all else ' '}] all sessions cleaned")
    print(f"  [{'x' if minutes_all else ' '}] all sessions have minutes")
    print(f"  [{'x' if reviewed else ' '}] REVIEW.md marked reviewed")
    print(f"  [{'x' if has_analysis else ' '}] AGENT_ANALYSIS.md generated")
    print(f"  [{'x' if post_edited else ' '}] post.md edited beyond template")
    return 0


if __name__ == "__main__":
    sys.exit(main())
