#!/usr/bin/env python3
"""
List all "how I built it" slugs under ~/journal/how-i-built-it/.

Usage:
  list_slugs.py [root]

Default root: ~/journal/how-i-built-it/
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

DEFAULT_ROOT = Path("~/journal/how-i-built-it").expanduser()


def main() -> int:
    root = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else DEFAULT_ROOT
    if not root.exists():
        print(f"(no drafts yet at {root})")
        return 0

    slugs = sorted(p for p in root.iterdir() if p.is_dir())
    if not slugs:
        print(f"(no slugs in {root})")
        return 0

    rows = [("slug", "sessions", "last captured", "cost", "tokens", "analysis", "status")]
    for s in slugs:
        manifest = s / "manifest.json"
        sessions: list[dict] = []
        status = "—"
        if manifest.exists():
            try:
                data = json.loads(manifest.read_text())
                sessions = data.get("sessions", []) or []
                status = data.get("status", "—") or "—"
            except json.JSONDecodeError:
                status = "(bad manifest)"
        last = max((x.get("captured_at", "") for x in sessions), default="") or "—"
        cost_total = sum(float(x.get("cost_usd_total") or 0) for x in sessions)
        tokens_total = sum(int(x.get("tokens_total") or 0) for x in sessions)
        cost_str = f"${cost_total:.4f}" if sessions else "—"
        tokens_str = f"{tokens_total:,}" if sessions else "—"
        analysis = "✅" if (s / "artifacts" / "AGENT_ANALYSIS.md").exists() else "❌"
        rows.append((s.name, str(len(sessions)), last, cost_str, tokens_str, analysis, status))

    widths = [max(len(r[i]) for r in rows) for i in range(len(rows[0]))]
    for i, row in enumerate(rows):
        print("  ".join(c.ljust(widths[j]) for j, c in enumerate(row)))
        if i == 0:
            print("  ".join("-" * w for w in widths))
    return 0


if __name__ == "__main__":
    sys.exit(main())
