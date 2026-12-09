#!/usr/bin/env python3
"""End-to-end runner for the Rajshahi dashboard skill.

Usage:
    python skills/rajshahi-dashboard/scripts/run.py --all
    python skills/rajshahi-dashboard/scripts/run.py --only aoi,climate
    python skills/rajshahi-dashboard/scripts/run.py --app --site --serve

Stages are the pipeline modules in src/rj. The runner only sequences them, so the
same code remains importable and testable on its own.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
STAGES = ["aoi", "climate", "land", "annual", "context"]


def python_exe() -> str:
    venv = ROOT / ".venv" / "bin" / "python"
    return str(venv) if venv.exists() else sys.executable


def run_module(module: str) -> None:
    print(f"\n=== {module} ===")
    env = os.environ.copy()
    env["PYTHONPATH"] = str(ROOT / "src")
    subprocess.run([python_exe(), "-u", "-m", f"rj.{module}"], cwd=ROOT, env=env, check=True)


def run_script(script: str, *args: str) -> None:
    print(f"\n=== {script} ===")
    subprocess.run([python_exe(), "-u", script, *args], cwd=ROOT, check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the Rajshahi dashboard end to end.")
    parser.add_argument("--all", action="store_true", help="run every pipeline stage, then app + site")
    parser.add_argument("--only", default="", help="comma-separated stages: " + ",".join(STAGES))
    parser.add_argument("--app", action="store_true", help="build the static dashboard")
    parser.add_argument("--site", action="store_true", help="assemble the hub folder")
    parser.add_argument("--serve", action="store_true", help="serve the repo on :8000 after building")
    args = parser.parse_args()

    stages = list(STAGES) if args.all else [s.strip() for s in args.only.split(",") if s.strip()]
    if not stages and not (args.app or args.site):
        parser.error("nothing to do: pass --all, --only ..., --app or --site")

    if not (ROOT / ".venv").exists():
        sys.exit("No .venv found. Run `make env` first.")

    for stage in stages:
        if stage not in STAGES:
            sys.exit(f"unknown stage '{stage}'. Choose from: {', '.join(STAGES)}")
        run_module(stage)

    if args.all or args.app:
        run_script("scripts/build_app.py")
    if args.site or args.all:
        run_script("scripts/build_site.py")

    print("\nDone.")
    print("  app:  apps/rajshahi/   -> http://localhost:8000/apps/rajshahi/")
    print("  hub:  site/            -> http://localhost:8000/site/")

    if args.serve:
        print("\nServing on http://localhost:8000 (Ctrl-C to stop)")
        subprocess.run([python_exe(), "-m", "http.server", "8000"], cwd=ROOT, check=False)


if __name__ == "__main__":
    main()
