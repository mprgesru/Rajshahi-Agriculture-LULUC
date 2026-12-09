"""Shared configuration and path helpers."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parents[2]
CONF = ROOT / "conf"
DATA = ROOT / "data"
RAW = DATA / "raw"
INTERIM = DATA / "interim"
PROCESSED = DATA / "processed"
DASH = DATA / "dashboard"

for _p in (RAW, INTERIM, PROCESSED, DASH, DASH / "layers", DASH / "series"):
    _p.mkdir(parents=True, exist_ok=True)


def load_yaml(name: str) -> dict[str, Any]:
    with open(CONF / name, encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def study_area() -> dict[str, Any]:
    return load_yaml("study_area.yml")


def epochs() -> dict[str, Any]:
    return load_yaml("epochs.yml")


def classes() -> dict[str, Any]:
    return load_yaml("classes.yml")


def sha256(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while block := fh.read(chunk):
            h.update(block)
    return h.hexdigest()


def write_manifest(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")


def layer_path(name: str) -> Path:
    return DASH / "layers" / name
