"""Standalone GrowAsist service for Raspberry Pi and other Linux hosts."""

from __future__ import annotations

from functools import lru_cache
import os
from pathlib import Path
import subprocess

__version__ = "0.34.0.dev21"


@lru_cache(maxsize=1)
def build_info() -> dict[str, str]:
    """Return running version plus optional release/commit metadata."""
    root = Path(__file__).resolve().parents[1]
    release = str(os.environ.get("GROWASIST_RELEASE_ID") or "").strip()
    if not release and root.parent.name == "releases":
        release = root.name
    commit = str(os.environ.get("GROWASIST_GIT_COMMIT") or "").strip()
    if not commit and (root / ".git").exists():
        try:
            commit = subprocess.check_output(
                ["git", "-C", str(root), "rev-parse", "--short=12", "HEAD"],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=1.5,
            ).strip()
        except (OSError, subprocess.SubprocessError):
            commit = ""
    if not commit and release.startswith("dev-") and "-" in release[4:]:
        commit = release.rsplit("-", 1)[-1]
    return {"version": __version__, "release": release, "commit": commit}
