# GrowAsist Raspberry Pi image

This directory builds a flashable Raspberry Pi 5 appliance image with the
official `rpi-image-gen` tool. The image is based on Raspberry Pi OS Lite
64-bit / Debian 13 (Trixie) and runs GrowAsist directly under systemd. Home
Assistant and Docker are not required on the target device.

## Included

- native GrowAsist web/API service on standard HTTP port 80;
- SQLite WAL data under `/var/lib/growasist`;
- a unique 256-bit API token generated on first boot;
- SSH public-key-only access for `growasist-admin`;
- I2C bus 1 enabled and bounded `/dev/i2c-1` service access;
- per-release Python environments, including Tapo, MQTT and camera dependencies;
- daily consistent SQLite and photo backup bundles retained for 30 days;
- root filesystem expansion on first boot;
- mDNS discovery at `http://growasist.local`.

The current appliance preset uses the `Europe/Istanbul` timezone and Turkey
Wi-Fi regulatory domain. Public release builds will expose these as build or
first-boot choices.

Automatic device control remains disabled.

## Build on macOS or Linux with Docker

Docker Desktop on Apple Silicon builds the image in an ARM64 Linux filesystem,
so macOS filesystem semantics cannot corrupt the Debian root filesystem being
assembled. The builder is pinned to `rpi-image-gen` v2.6.0.

```sh
GROWASIST_SSH_PUBLIC_KEY_FILE="$HOME/.ssh/id_ed25519.pub" \
./image/build-image-docker.sh
```

The first build downloads and caches the builder toolchain. Later builds reuse
that builder image.

## Build natively

Use an up-to-date 64-bit Raspberry Pi OS Bookworm or Trixie host. Keep the
HAOS boot medium untouched and use a separate build host/media.

```sh
git clone --branch v2.6.0 https://github.com/raspberrypi/rpi-image-gen.git
cd rpi-image-gen
sudo ./install_deps.sh
cd /path/to/GrowAsist
RPI_IMAGE_GEN_DIR=/path/to/rpi-image-gen \
GROWASIST_SSH_PUBLIC_KEY_FILE="$HOME/.ssh/id_ed25519.pub" \
./image/build-image.sh
```

The compressed image and checksums are written under `dist/image/`. Flash the
image with Raspberry Pi Imager using **Use Custom**. Prefer a separate USB SSD,
NVMe drive, or microSD card for the first cutover test.

## First boot

Connect Ethernet before booting. Then:

```sh
ssh growasist-admin@growasist.local
sudo growasistctl token
sudo growasistctl check
```

Open `http://growasist.local` and enter the printed token. Useful commands
are `sudo growasistctl status`, `backup`, `logs`, `restart`, and
`import-ha /path/to/journal.json`.

Routine application development does not require another image build. From the
development checkout, run:

```sh
GROWASIST_SSH_IDENTITY_FILE="$HOME/.ssh/id_ed25519" \
./scripts/deploy-dev.sh growasist-admin@growasist.local
```

For an appliance made before per-release environments were introduced, first run
`./scripts/bootstrap-appliance.sh growasist-admin@growasist.local` with the same
SSH environment variables. This installs `python3-venv` and updates the launcher,
release manager, backup tools and systemd units. It does not restart the running
application or change its current release. It requires Internet access to Debian
package repositories and passwordless sudo, like development deployment.

Each deployment is installed beside the current release. Its `.venv` is created
at the final release path and dependencies from `pyproject.toml` are installed
there. `dependencies.lock.txt` records the resolved versions for diagnostics.
This is a deployment record, not a reproducible, hash-pinned dependency lock.
Image builds and deployments need access to the Python package index; PyAV must
have a compatible binary wheel (its FFmpeg libraries are bundled). A failed
dependency install leaves the running release untouched. Do not copy `.venv`
between release paths or install dependencies into the system Python.

Activation happens only after dependency installation, import checks, a database
backup and a preflight check against a copy of the live journal;
failed service health automatically restores the previous release. Manual
recovery is available with `sudo growasistctl rollback`. The service, CLI, backup
and preflight all use the selected release's interpreter. Older releases without
a virtual environment continue to use `/usr/bin/python3` on rollback; an incomplete
new environment is an error. Rollback restores application code, not database data.

`sudo growasistctl backup` retains the existing single `.db` backup interface used
by release preflight. `sudo growasistctl backup-bundle` and the daily timer create
a `.tar.gz` containing a consistent `growasist.db`, all photos referenced by that
snapshot under `media/`, and a `manifest.json` with SHA-256 checksums. Measurements,
IoT connection settings and journal tables are in the same SQLite snapshot. A
missing or damaged referenced photo fails the bundle instead of producing a
partial backup. Orphan media and `/etc/growasist/growasist.env` are not included.
Keep the API token separately if preserving it is important. Backup files may
contain IoT credentials and are created with owner-only permissions.

To restore a trusted bundle, stop GrowAsist, verify every file against its manifest,
and replace the database and `media/` together in a clean data directory. Remove
old SQLite `-wal`/`-shm` companions while the service is stopped, restore ownership
to `growasist:growasist`, run `growasistctl check`, then start the service. Keep the
previous data directory until verification completes. Automatic restore is not
provided by this release. A legacy rollback release without `backup-bundle`
continues to make database-only daily backups.

The daily backups are on the same physical disk. Configure an off-device backup
before treating the appliance as the only copy of a cultivation journal.
