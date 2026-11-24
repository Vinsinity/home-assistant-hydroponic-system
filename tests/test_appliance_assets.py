"""Regression checks for the Raspberry Pi appliance release layout."""

from __future__ import annotations

from pathlib import Path
import stat
import tomllib

from growasist import __version__


ROOT = Path(__file__).resolve().parents[1]


def _text(relative_path: str) -> str:
    return (ROOT / relative_path).read_text(encoding="utf-8")


def test_package_versions_match() -> None:
    project = tomllib.loads(_text("pyproject.toml"))
    assert project["project"]["version"] == __version__


def test_appliance_runs_only_the_current_release() -> None:
    service = _text("image/assets/growasist.service")
    backup = _text("image/assets/growasist-backup")
    control = _text("image/assets/growasistctl")
    launcher = _text("image/assets/growasist-run-release")
    assert "WorkingDirectory=/opt/growasist/current" in service
    assert "PYTHONPATH=/opt/growasist/current" in service
    for text in (service, backup, control):
        assert "/usr/local/libexec/growasist-run-release" in text
        assert "/opt/growasist/current" in text
    assert 'export PYTHONPATH="$release_dir"' in launcher
    assert 'interpreter="$release_dir/.venv/bin/python"' in launcher


def test_appliance_uses_standard_http_without_running_as_root() -> None:
    service = _text("image/assets/growasist.service")
    discovery = _text("image/assets/growasist-avahi.service")
    manager = _text("image/assets/growasist-release-manager")
    assert "User=growasist" in service
    assert "--port 80" in service
    assert "AmbientCapabilities=CAP_NET_BIND_SERVICE" in service
    assert "CapabilityBoundingSet=CAP_NET_BIND_SERVICE" in service
    assert "<port>80</port>" in discovery
    assert "health_url=http://127.0.0.1/api/v1/health" in manager


def test_appliance_starts_after_first_boot_is_already_complete() -> None:
    service = _text("image/assets/growasist.service")
    assert "Wants=growasist-firstboot.service" in service
    assert "Requires=growasist-firstboot.service" not in service
    assert "network-online.target" not in service


def test_release_activation_is_backup_and_preflight_gated() -> None:
    manager = _text("image/assets/growasist-release-manager")
    backup = manager.index("backup_path=$(/usr/local/libexec/growasist-backup)")
    preflight = manager.index('preflight_release "$candidate" "$backup_path"')
    activate = manager.index('atomic_link "$candidate" "$current_link"')
    assert backup < preflight < activate
    assert 'echo "Health check failed; restoring previous release"' in manager
    assert 'atomic_link "$old_release" "$current_link"' in manager
    assert manager.index('growasist-prepare-release "$candidate"') < backup
    assert 'growasist-run-release "$release_dir"' in manager


def test_development_release_root_is_traversable_by_service_user() -> None:
    deploy = _text("scripts/deploy-dev.sh")
    assert "sudo chmod 0755 '$remote_release'" in deploy


def test_image_contains_release_and_sync_dependencies() -> None:
    layer = _text("image/layer/growasist-core.yaml")
    assert "- rsync" in layer
    assert "- python3-venv" in layer
    assert 'release_name="image-${IGconf_artefact_version}"' in layer
    assert 'ln -s "releases/$release_name"' in layer
    assert '"$assets/growasist-release-manager"' in layer
    assert '"$assets/growasist-run-release"' in layer
    assert '"$assets/growasist-prepare-release"' in layer
    assert layer.index('chroot "$1" /usr/local/libexec/growasist-prepare-release') < layer.index('ln -s "releases/$release_name"')
    assert '"$assets/growasist-i2c.conf" "$1/etc/modules-load.d/"' in layer
    assert _text("image/assets/growasist-i2c.conf").strip() == "i2c-dev"
    assert "After=systemd-modules-load.service" in _text("image/assets/growasist.service")


def test_setup_tools_remain_addressable_from_secondary_navigation() -> None:
    shell = _text("growasist/web/index.html")
    application = _text("growasist/web/app.js")
    for module in ("plants", "profiles", "nutrients", "hardware", "iot"):
        assert f'data-nb-view="setup/{module}"' in shell
        assert f'"{module}"' in application
    assert 'data-nb-view="environments"' in shell
    assert 'data-nb-view="dosing"' in shell
    assert 'data-setup-shortcut="dosing"' not in shell
    assert 'data-nb-view="setup/profiles"' in shell
    assert "state.profiles?.[stage]?.nutrient_ids" not in application
    assert "function renderProfiles" in application
    assert "Bağımsız hedef setleri" in application
    assert "Bitki türü · cultivar · besin markası · ürün · pompa · doz miktarı" in application
    assert 'name="plant_id"' in application
    assert 'name="grow_profile_id"' in application
    assert "/api/v1/grow-profiles" in application
    assert "/api/v1/grow-profiles/remove" in application
    assert "Kopyala" in application
    assert "Markalar ve ürünler" in application
    assert "Benim ürünlerim" in application
    assert "renderNutrientProfiles" not in application
    assert "/api/v1/nutrients/catalog/add" in application
    assert "/api/v1/i2c/discover" in application
    assert "/api/v1/i2c/enroll" in application
    assert "/api/v1/i2c/remove" in application
    assert "function renderIoT" in application
    assert "Yerel ağ cihazları" in application
    assert "/api/v1/dosing/calibration/start" in application
    assert "data-add-hardware" not in application
    assert "I²C adresi" not in application
    assert "Ölçülen hacim · ml" in application
    assert "data-start-nutrient-set" in application
    assert "Bu yetiştirmenin besinleri" in application
    assert "profil kütüphanesini değiştirmez" in application
    assert "Aşama hedefleri" in application
    assert "stageNutrientFields" not in application
    assert "#setup/${setupView || currentSetupView}" in application
    assert "KÜTÜPHANE" in shell
    assert "CİHAZLAR VE KONTROL" in shell
    assert "Bugün" in _text("growasist/web/notebook.js")
    for view in ("monitoring", "connections", "photos"):
        assert f'data-nb-view="{view}"' in shell
    for technical_copy in ("Home Assistant kullanılmıyor", "Raspberry Pi üzerinde", "SQLITE"):
        assert technical_copy not in shell + application


def test_operational_scripts_are_executable() -> None:
    paths = (
        "image/assets/growasist-release-manager",
        "image/assets/growasist-run-release",
        "image/assets/growasist-prepare-release",
        "image/assets/growasist-backup",
        "image/assets/growasistctl",
        "scripts/deploy-dev.sh",
        "scripts/bootstrap-appliance.sh",
        "tests/appliance_release_manager_smoke.sh",
    )
    for relative_path in paths:
        mode = (ROOT / relative_path).stat().st_mode
        assert mode & stat.S_IXUSR, relative_path


def test_daily_backup_includes_media_without_changing_release_db_backup() -> None:
    assert "growasist-backup --bundle" in _text("image/assets/growasist-backup.service")
    assert "backup_path=$(/usr/local/libexec/growasist-backup)" in _text("image/assets/growasist-release-manager")
    backup = _text("image/assets/growasist-backup")
    assert "command=backup-bundle" in backup
    assert "Legacy release" in backup


def test_bootstrap_and_deploy_use_same_appliance_helpers() -> None:
    bootstrap = _text("scripts/bootstrap-appliance.sh")
    assert "python3-venv" in bootstrap
    assert "systemctl daemon-reload" in bootstrap
    assert "systemctl restart" not in bootstrap
    assert "growasist-run-release growasist-prepare-release growasist-release-manager growasist-backup" in bootstrap
    assert "bootstrap-appliance.sh" in _text("scripts/deploy-dev.sh")
