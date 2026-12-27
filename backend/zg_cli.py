"""ZeroGravity Terminal CLI (`zg`) for headless/TUI control."""

from __future__ import annotations

import argparse
import json
import sys
import httpx

DEFAULT_URL = "http://127.0.0.1:8766"


def main() -> None:
    parser = argparse.ArgumentParser(prog="zg", description="ZeroGravity Local Agent CLI")
    parser.add_argument("--url", default=DEFAULT_URL, help="ZeroGravity backend URL")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status", help="Check backend & Ollama status")
    sub.add_parser("diff", help="Show workspace Git diff")
    sub.add_parser("memory", help="List persistent agent memory entries")
    run_p = sub.add_parser("run", help="Launch a mission")
    run_p.add_argument("prompt", help="Mission prompt or slash command (/swarm, /boost, /goal, ...)")
    run_p.add_argument("--auto", action="store_true", help="Run in Turbo/Full-Auto mode")

    args = parser.parse_args()
    with httpx.Client(base_url=args.url, timeout=15.0) as client:
        if args.cmd == "status":
            print(json.dumps(client.get("/health").json(), indent=2))
        elif args.cmd == "diff":
            print(client.get("/api/git/diff").json().get("diff") or "No uncommitted changes.")
        elif args.cmd == "memory":
            print(json.dumps(client.get("/api/memory").json(), indent=2))
        elif args.cmd == "run":
            payload = {
                "prompt": args.prompt,
                "autonomy_mode": "full_auto" if args.auto else None,
            }
            print(json.dumps(client.post("/api/missions", json=payload).json(), indent=2))


if __name__ == "__main__":
    main()
