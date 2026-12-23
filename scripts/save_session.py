"""Copies the conversation of the agent that just ran next to its results, where it is
encrypted with them: every message, tool call and screenshot, to see why a bug was missed.

Claude Code keeps each conversation in ~/.claude/projects/<folder>/<session id>.jsonl. Only the
session named in agent-output.json is copied: on your own machine that folder holds the others too.
Usage: python3 scripts/save_session.py <agent-output.json> <copy.jsonl>"""
import json
import os
import re
import shutil
import sys
from pathlib import Path


def session_id(output):
    try:
        data = json.loads(Path(output).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if isinstance(data, list):   # some versions print every message: the result comes last
        data = next((m for m in reversed(data) if isinstance(m, dict) and m.get("type") == "result"), None)
    sid = data.get("session_id") if isinstance(data, dict) else None
    return sid if isinstance(sid, str) and re.fullmatch(r"[A-Za-z0-9-]+", sid) else None


def main(argv):
    if len(argv) != 3:
        sys.exit(__doc__)
    sid = session_id(argv[1])
    home = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
    found = sorted(home.glob(f"projects/*/{sid}.jsonl")) if sid else []
    if not found:
        print("No conversation to keep")
        return 1
    shutil.copyfile(found[0], argv[2])
    print("Conversation kept with the results")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
