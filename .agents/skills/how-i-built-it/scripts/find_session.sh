#!/usr/bin/env bash
# Resolve a pi session JSONL path.
# Usage:
#   find_session.sh latest [cwd]            -> latest session for cwd (default: $PWD)
#   find_session.sh <id-or-prefix>          -> search across all session dirs
set -euo pipefail

SESSIONS_ROOT="${HOME}/.pi/agent/sessions"
mode="${1:-latest}"

encode_cwd() {
    local p="$1"
    # pi encoding: leading "--", "/" -> "-", trailing "--"
    local stripped="${p#/}"
    stripped="${stripped%/}"
    echo "--${stripped//\//-}--"
}

if [[ "$mode" == "latest" ]]; then
    cwd="${2:-$PWD}"
    enc="$(encode_cwd "$cwd")"
    dir="${SESSIONS_ROOT}/${enc}"
    if [[ ! -d "$dir" ]]; then
        echo "No session dir found for cwd: $cwd (looked in $dir)" >&2
        exit 1
    fi
    # latest by mtime: filenames encode session START time, but pi keeps
    # appending to the active session, so mtime is the right signal.
    latest=""
    for candidate in "$dir"/*.jsonl; do
        [[ -f "$candidate" ]] || continue
        if [[ -z "$latest" || "$candidate" -nt "$latest" ]]; then
            latest="$candidate"
        fi
    done
    if [[ -z "$latest" ]]; then
        echo "No .jsonl sessions in $dir" >&2
        exit 1
    fi
    echo "$latest"
    exit 0
fi

# Search by id or prefix across all session dirs
matches=()
while IFS= read -r f; do
    matches+=("$f")
done < <(find "$SESSIONS_ROOT" -type f -name "*${mode}*.jsonl" 2>/dev/null)

if (( ${#matches[@]} == 0 )); then
    echo "No session matched: $mode" >&2
    exit 1
fi
if (( ${#matches[@]} > 1 )); then
    echo "Multiple sessions matched '$mode':" >&2
    printf '  %s\n' "${matches[@]}" >&2
    exit 2
fi
echo "${matches[0]}"
