# GrowAsist standalone architecture

## Product boundary

GrowAsist Core is the primary product. It runs on Raspberry Pi OS or another
Linux host and owns cultivation identity, independent plant, grow-profile, and
nutrient libraries, the append-only journal, device assignments, sensor history,
deterministic safety rules, and the read-only Grow Assistant context.

Home Assistant becomes an optional adapter. It may supply entities or receive
GrowAsist state, but GrowAsist Core must start, preserve its journal, and expose
its local API without Home Assistant being installed or reachable.

## Initial runtime

The standalone product exposes read-only monitoring and explicitly confirmed,
bounded equipment operations. Automatic control remains disabled. It provides:

- a Python service with no Home Assistant runtime dependency;
- an authenticated local web panel and versioned mutation/read API;
- cultivation start, stage transition, finish, custom-species, system setup,
  and append-only journal application services;
- SQLite WAL storage with `synchronous=FULL`;
- immutable journal-event rows enforced by SQLite triggers;
- immutable full-state revisions for recovery;
- checksummed Home Assistant journal import and compatible export;
- a consistent online SQLite backup command;
- a Raspberry Pi-compatible Docker image and Compose service;
- a flashable Raspberry Pi 5 appliance image based on Raspberry Pi OS Lite
  64-bit / Debian 13 Trixie, with a hardened systemd service and backup timer.

The existing custom integration remains available as a migration adapter while
the standalone UI and device adapters are built. Journal schema 7 separates
plant identity, grow-profile targets, and nutrient selections without
discarding cultivation records or append-only events.

## Runtime layout

```text
Browser (Overview / Monitoring / My Plants / Photos / Journal / Connections)
  │
  ▼
GrowAsist local API and web panel
  ├── cultivation service
  ├── independent plant, grow-profile, and nutrient catalogues
  ├── append-only journal store
  ├── individual plants, circuits, placements and authenticated local photos
  ├── sensor history and time-weighted daily summary service
  ├── deterministic rules and safety engine (disabled initially)
  └── device registry
       ├── Shelly local RPC/mDNS adapter
       ├── TP-Link/Tapo local adapter
       ├── MQTT adapter
       ├── ONVIF/HTTP/RTSP camera adapter
       ├── Atlas EZO/PCA9685 I²C gateway
       └── optional Home Assistant adapter
```

Discovery and control remain separate. mDNS, SSDP, WS-Discovery, UDP broadcasts,
and address scans can identify candidates. A device is not
controllable until an adapter authenticates it, reads its capabilities, and the
user assigns those capabilities to a grow-system role.

## Storage guarantees

The appliance database is `/var/lib/growasist/growasist.db`; containers use
`/data/growasist.db`. Telemetry, private connection configuration and media
metadata use separate tables; image bytes live under the adjacent `media/`
directory. `backup-bundle` captures a consistent database plus every referenced
image with checksums. JSON journal export does not contain credentials, telemetry
or image bytes. Every
state save and every newly observed journal event are committed in one
transaction. A journal event ID cannot be updated or deleted. Saving a stale
state merges missing historical events back in rather than removing them.

Full state revisions are append-only. They protect against application-level
replacement and allow recovery if the current-state row fails checksum
validation. They do not protect against loss of the storage device, so scheduled
off-device backups remain mandatory.

## Application release model

The base image and application lifecycle are independent. The image installs an
initial release under `/opt/growasist/releases`; an atomic `current` symlink
selects what systemd runs. Development and product updates install a sibling
release without changing `/var/lib/growasist`.

Before activation, the release manager creates an online SQLite backup and runs
the candidate against a disposable copy of the live journal. It then restarts
the service and requires the local health endpoint to succeed. Failure switches
the symlink back automatically. The previous successful release remains
available for an explicit rollback.

## Delivery order

1. Standalone core, durable storage, HA export import, health API. **Complete.**
2. Standalone web shell, authentication, setup flow, cultivation and journal UI.
   **Usable first slice complete.**
3. Device registry plus read-only Shelly/Tapo identity discovery and explicit
   candidate enrolment. **Implemented with monitoring and qualified adapters.**
4. Atlas EZO/PCA9685 hardware gateway and sensor history. **Bus discovery,
   enrolment, model-qualified sensor readings, bounded motor test, calibration
   and continuous history implemented.**
5. Qualified Shelly, Tapo/Kasa, MQTT and camera telemetry/control adapters;
   optional Home Assistant bridge for other integrations. **Implemented.**
   Direct Tuya, BLE and other native transports remain separate work.
6. Read-only Grow Assistant provider abstraction.
7. Deterministic automation with interlocks, watchdogs, audit events, manual
   override, and fail-safe states.

AI is never an actuator authority. It may summarize and recommend; only the
deterministic safety engine may request device commands.

Each application release has its own prepared `.venv` and dependency manifest.
Activation and preflight use the same interpreter; legacy rollback retains the
old interpreter fallback. A failed preparation never silently falls back to
global dependencies. Physical device qualification remains separate from
protocol and browser tests; see `GROWASIST_034.md`.
