"""Exercise appliance interpreters without touching a live Pi or package index."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys

import pytest


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "image" / "assets"


def _release(tmp_path: Path) -> Path:
    release = tmp_path / "release with spaces"
    package = release / "growasist"
    package.mkdir(parents=True)
    (release / "pyproject.toml").write_text('[project]\nname="fixture"\nversion="1"\n')
    (package / "__init__.py").touch()
    (package / "__main__.py").write_text(
        "import json, os, sys\n"
        "print(json.dumps({'prefix':sys.prefix, 'path':os.environ['PYTHONPATH'], "
        "'args':sys.argv[1:], 'user_site':os.environ['PYTHONNOUSERSITE']}))\n"
    )
    return release


def _launch(release: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["sh", str(ASSETS / "growasist-run-release"), str(release), "--data-dir", "a b", "check"],
        capture_output=True, text=True,
    )


def test_launcher_pins_code_and_interpreter_to_resolved_release(tmp_path: Path) -> None:
    release = _release(tmp_path)
    subprocess.run([sys.executable, "-m", "venv", "--without-pip", str(release / ".venv")], check=True)
    (release / ".growasist-requires-venv").touch()
    (release / ".growasist-venv-ready").touch()
    current = tmp_path / "current"
    current.symlink_to(release, target_is_directory=True)
    result = _launch(current)
    assert result.returncode == 0, result.stderr
    info = json.loads(result.stdout)
    assert Path(info["prefix"]).resolve() == (release / ".venv").resolve()
    assert Path(info["path"]).resolve() == release.resolve()
    assert info["args"] == ["--data-dir", "a b", "check"]
    assert info["user_site"] == "1"


def test_launcher_preserves_legacy_system_python_rollback(tmp_path: Path) -> None:
    if not Path("/usr/bin/python3").exists():
        pytest.skip("Legacy appliance interpreter is not available on this host")
    release = _release(tmp_path)
    result = _launch(release)
    assert result.returncode == 0, result.stderr
    assert Path(json.loads(result.stdout)["path"]).resolve() == release.resolve()


@pytest.mark.parametrize("has_interpreter", [False, True])
def test_incomplete_dependency_install_cannot_fall_back(tmp_path: Path, has_interpreter: bool) -> None:
    release = _release(tmp_path)
    (release / ".growasist-requires-venv").touch()
    if has_interpreter:
        binary = release / ".venv/bin/python"
        binary.parent.mkdir(parents=True)
        binary.symlink_to(sys.executable)
    result = _launch(release)
    assert result.returncode != 0
    assert "installation did not finish" in result.stderr
    assert result.stdout == ""


def test_broken_venv_cannot_silently_use_global_dependencies(tmp_path: Path) -> None:
    release = _release(tmp_path)
    (release / ".venv").mkdir()
    result = _launch(release)
    assert result.returncode != 0
    assert "environment is incomplete" in result.stderr


@pytest.mark.parametrize("failure", ["", "install", "check", "import"])
def test_preparation_marks_ready_only_after_dependency_validation(tmp_path: Path, failure: str) -> None:
    release = _release(tmp_path)
    (release / "custom_components").mkdir()
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    # Stub only privileged/remote dependencies; execute the real preparation sequence.
    fake_python = fake_bin / "python3"
    fake_python.write_text("#!" + sys.executable + "\n" + '''
import os, pathlib, sys
args = sys.argv[1:]
with open(os.environ['PREPARE_LOG'], 'a') as log:
    log.write(repr(args) + '\\n')
if args[:2] == ['-m', 'venv']:
    binary = pathlib.Path(args[2]) / 'bin/python'
    binary.parent.mkdir(parents=True, exist_ok=True)
    binary.symlink_to(__file__)
failure = os.environ.get('PREPARE_FAIL')
if (failure == 'install' and args[:3] == ['-m', 'pip', 'install']
    or failure == 'check' and args[:3] == ['-m', 'pip', 'check']
    or failure == 'import' and args[0] == '-c'):
    sys.exit(7)
if args[:3] == ['-m', 'pip', 'freeze']:
    print('fixture==1')
''')
    fake_python.chmod(0o755)
    (fake_bin / "chown").write_text("#!/bin/sh\nexit 0\n")
    (fake_bin / "chown").chmod(0o755)
    script = tmp_path / "prepare"
    script.write_text((ASSETS / "growasist-prepare-release").read_text().replace(
        "/usr/bin/python3", '"' + str(fake_python) + '"'))
    log_path = tmp_path / "prepare.log"
    env = {**os.environ, "PATH": str(fake_bin) + os.pathsep + os.environ["PATH"],
           "PREPARE_LOG": str(log_path), "PREPARE_FAIL": failure}
    result = subprocess.run(["sh", str(script), str(release)], env=env, text=True, capture_output=True)
    assert (release / ".growasist-requires-venv").exists()
    assert (release / ".growasist-venv-ready").exists() == (failure == "")
    assert (result.returncode == 0) == (failure == ""), result.stderr
    if not failure:
        assert (release / "dependencies.lock.txt").read_text() == "fixture==1\n"
        log = log_path.read_text()
        assert "--only-binary=av" in log
        assert "import kasa, paho.mqtt.client, av" in log


def test_all_appliance_shell_assets_parse() -> None:
    scripts = [p for p in ASSETS.iterdir() if p.read_bytes().startswith(b"#!/bin/sh")]
    scripts += list((ROOT / "scripts").glob("*.sh"))
    for script in scripts:
        shell = "bash" if "bash" in script.read_text().splitlines()[0] else "sh"
        subprocess.run([shell, "-n", str(script)], check=True, capture_output=True)
