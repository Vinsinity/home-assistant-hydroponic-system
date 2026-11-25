# GrowAsist

Standalone Raspberry Pi grow system in development, with the existing Home
Assistant integration retained as a compatible adapter during migration.

## Standalone Raspberry Pi core

The standalone Core (0.34 development series) includes:

- `growasist serve` starts the authenticated local web panel and API;
- **Kokpit** (`#cockpit`) provides a live autonomous grow overview with computed VPD, stage-target range bands, active alarms, emergency stop (`E-STOP`), IoT switch controls, and daily dosing budget status;
- **Otomasyon** (`#automation`) configures light schedules, hysteresis-based climate rules for Shelly/Tapo/MQTT/HA switches, safety-locked autonomous dosing (Waveshare Motor HAT and Atlas EZO-PMP/PMPL), and optional webhook/ntfy/Telegram alarm notifications. Automation starts disabled (`engine_enabled: false`) until explicitly armed;
- one persistent cultivation area owns the growing method, medium, volume, lights,
  plants and cycles. One settings form edits the tent; no area or environment
  creation/selection API remains. All I²C and IoT channels use this area automatically.
  The sidebar opens **Günlük**, **Bitkiler**, **Döngü** and **Alan ayarları**
  directly, without choosing an area. **İzleme** uses the same title in the menu
  and page, with the existing compact 4/5/6-column sensor cards;
- the grow-start flow selects plant/genetics, a reusable grow profile, and an
  optional nutrient set separately, then snapshots those choices with the
  method, growing medium, safe approved-IoT identities, and approved local I²C
  assignments;
- the append-only **Journal** records dated manual measurements, water and named
  nutrient applications, plant observations, care tasks, photos and harvests.
  Corrections and cancellations add an event and retain the original record;
  [daily journal usage](docs/ACTIVE_JOURNAL.md) explains the Turkish UI;
- the sidebar separates **Plant Library**, **Profiles**, and **Nutrients** into
  independent workspaces. Plant Library owns species/cultivar identity, Profiles
  owns stage and environmental targets, Nutrients owns product catalogue and
  inventory, and **Dosing** owns pumps and calibration;
- **Profiles** is a standalone CRUD library: users can create, copy, rename,
  edit, or delete any profile. A profile never owns a plant, cultivar, nutrient,
  pump, or dose, and a deleted starter profile stays deleted;
- the persisted schemas enforce the same boundary: Plant Library records carry
  no stage targets, Profiles carry no plant/product references, the independent
  nutrient inventory carries no plant/profile/hardware records, IoT owns only
  approved network devices, and local Hardware owns only I²C assignments and
  safety configuration. Only a cultivation combines their separate immutable
  snapshots;
- **Nutrients** includes a versioned built-in catalogue of 367 products across
  20 major manufacturers. It contains only **Brands & Products** and **My
  Products**; grow profiles never appear inside this workspace;
- 79 internal manufacturer product-set mappings separate water/medium variants
  and filter choices by hydroponic, coco, or soil setup only during grow start;
- selecting a brand series at grow start copies its product identities and stage
  map into that cultivation's immutable nutrient snapshot. It does not change
  the grow profile or silently add products to the user's inventory. These
  mappings contain no feed rates; current manufacturer charts and actual
  plant/water conditions remain authoritative;
- nutrient-product identity and physical hardware remain separate records. A
  pump channel keeps only a nutrient ID reference and calibration; saving any
  of them never enables equipment control;
- **Monitoring** records enrolled Atlas and network sensor/switch/camera channels,
  including units, observation time, invalid/unavailable/stale quality, real
  history charts, and time-weighted daily summaries with coverage. Monitoring
  shows a shared chart with 1/6/24-hour and 7/30-day windows and same-channel
  sensor comparison. Bounded chart responses include the full period, bucket
  extrema and explicit gaps instead of silently truncating to 10,000 samples;
- **My Plants** stores independent plant instances, dated placements and cycle
  memberships. Plants can move between bucket/slot positions in the tent; the finish form records
  each plant's outcome and leaves continuing plants in their physical location;
- **Photos** stores authenticated local images attached to plants or cultivations,
  with a gallery and historical placement context;
- **IoT devices** discovers and authenticates qualified Shelly Gen1/Gen2+, TP-Link/Tapo/Kasa,
  Home Assistant, MQTT, and ONVIF/HTTP/RTSP cameras. Discovered channels must be
  selected before enrolment. Explicit switch operations verify fresh capability
  and resulting state. Credentials stay outside UI/state exports;
- SQLite WAL storage keeps immutable journal events and full state revisions;
  telemetry uses separate indexed tables in the same database, so polling does
  not create a new full-state revision;
- checksummed exports from the current Home Assistant panel can be merged with
  `growasist import-ha` without treating missing events as deletions;
- `growasist check` verifies storage integrity and `growasist backup` creates a
  consistent database backup;
- `Dockerfile` and `compose.yaml` provide the initial Raspberry Pi OS runtime.
- `image/` builds a complete flashable Raspberry Pi 5 appliance image; the
  target Pi does not require Home Assistant, Docker, or a manual Python setup.
- `scripts/deploy-dev.sh` tests and transfers only the application release over
  SSH; routine development does not rebuild or rewrite the appliance image.

See [the standalone architecture](docs/STANDALONE_ARCHITECTURE.md) and
[Raspberry Pi development guide](docs/RASPBERRY_PI.md), plus the
[manufacturer nutrient catalogue](docs/NUTRIENT_CATALOG.md). Automatic equipment
control remains disabled in this slice.

On the Raspberry Pi appliance, open `http://<raspberry-pi-ip>` and enter the
first-boot token. Container development remains on port `8080`. Home Assistant
is not required by this runtime. Yerel Donanım performs read-only Atlas/PCA9685
I²C discovery, while IoT Cihazları separately discovers Shelly, TP-Link/Tapo,
Tuya candidates, and SSDP devices.
I2C addresses come from the physical bus rather than a manual form. Every
candidate requires explicit enrolment; PCA9685-compatible responses also require
the user to confirm the attached board type. Eleven EZO I²C sensor families
and EZO-PMP/PMPL are described by the capability catalogue. Automatic control
remains disabled. Manual switch and bounded pump/calibration operations require
explicit confirmation and fresh device checks. UART/USB/OEM Atlas products,
direct Tuya and other unimplemented transports are not implied by discovery.
See [the supported connections and growing workflow](docs/GROWASIST_034.md).

## Existing Home Assistant adapter (0.32.0)

### Grow tracking and Assistant

- Stores every cultivation under a permanent unique ID; starting a new cultivation does not replace completed history.
- Keeps an append-only event journal for stage transitions, notes, water work, nutrient/pH doses, reservoir volume, calibration, maintenance, photos, alarms, and future read-only assistant records.
- Mirrors the complete cultivation journal to a second Home Assistant storage document and can download a checksummed JSON backup from the Calendar tab.
- Stores a persistent Plant Library with editable Tomato, Lettuce, Cannabis, Basil, Strawberry, Pepper, and Cucumber starting profiles, plus user-created species.
- Keeps per-species stage targets for schedule, photoperiod, light, temperature, humidity, VPD, CO2, pH, EC, water temperature, and dissolved oxygen.
- Labels built-in targets as editable starting examples rather than universal recipes; crop and cultivar differences remain the user's responsibility.
- Stores Cannabis growth type (Photoperiod or Autoflower), breeder/seed bank, and breeder-specific strain records separately instead of treating them as one cultivar string.
- Ships a versioned, editable catalog snapshot with 249 breeder-specific Cannabis offerings from official Royal Queen Seeds, Barney's Farm, Dutch Passion, Sensi Seeds, and Fast Buds catalogs; Amnesia Seeds remains available as a custom source entry.
- Provides a four-step grow-start wizard that captures plant/genetics, editable starting profile and initial stage, selected nutrient products/program, grow area/method/medium/light context, start date, and notes before a final review.
- Stores a reusable grow setup with area dimensions, plant capacity, cultivation method, growing medium, conditional hydroponic volumes, fixture identity/power/count, dimmer, height, and daily light schedule.
- Takes immutable snapshots of the selected plant profile, selected genetics/breeder identity, chosen nutrient products, and grow area/medium/light profile when a cultivation starts, so later library or configuration edits cannot rewrite historical grow context. Large catalogs remain separate; only the selected cultivar is copied into each cultivation.
- Adds a product-focused Overview with grow/stage day, today's light plan, recent journal records, and quick actions for notes, water, nutrients, and photos.
- Hides unconfigured metric and security panels behind compact setup prompts instead of filling the Overview with empty technical cards.
- Adds a read-only Grow Assistant powered by Home Assistant's official AI Task providers. The selected model receives grow context but no Home Assistant control API or tools.
- Lets the user choose 24-hour or 7-day sensor summaries, response language/detail, optional camera snapshots, and optional persistent notifications.
- Appends every generated Assistant report to the same immutable cultivation journal as an `ai_recommendation` event.

### Monitoring and local hardware

- Optionally discovers Atlas Scientific EZO pH, EC, DO, and RTD circuits directly on Raspberry Pi I2C bus 1.
- Creates native Home Assistant sensor entities and polls them locally every 30 seconds.
- Shows `/dev/i2c-1` availability, discovered circuit addresses, types, and firmware under Setup → Hardware.
- Keeps automatic hardware control disabled; administrators can run an explicitly confirmed, bounded 1-30 second Motor HAT calibration test.
- Separates read-only I2C discovery candidates from enrolled devices; nothing is activated until the user adds it.
- Provides one device list plus a discovery/add pane without vendor-specific auto-enable toggles.
- Supports persistent manual I2C addresses and a 10-300 second polling interval.
- Exposes guarded pH, EC, DO, and RTD calibration commands after an explicit confirmation.
- Discovers PCA9685 Motor HATs at `0x40`-`0x4f` using register reads only and lists them with outputs locked.

- Stores six editable example stage profiles in one Home Assistant storage document.
- Provides a dedicated responsive profile editor panel.
- Uses Home Assistant cards, controls, spacing, and theme variables in the panel.
- Keeps daily product navigation focused on Overview, Journal, Album, Area & Light, Assistant, and Setup. Connections, Plant Library, profiles, nutrients, hardware, and dosing use dedicated nested `/setup/...` routes beneath Setup.
- Shows current readings with 24-hour Recorder history charts.
- Lets administrators change device, sensor, and equipment mappings without opening the integration options dialog.
- Supports unlimited camera and moisture-sensor mappings with a security overview and water-alarm state.
- Shows configured cameras and safety sensors on the Overview while keeping the empty state compact.
- Maps an RDWC water-level sensor and RDWC circulation pump; air-circulation fans remain outside automatic control.
- Shows live sensor values beside the selected profile targets.
- Maps multiple environmental devices, automatically discovers their CO2, temperature, and humidity entities, and averages available readings.
- Calculates live VPD from the discovered average temperature and humidity.
- Maps VPD, nutrient PPM, pH, dissolved oxygen, and water-temperature sensors.
- Maps lights, CO2 valve, exhaust/inline/circulation fans, climate, dehumidifier, and chiller controls.
- Keeps the control engine disabled by default.
- Does not create dozens of `input_number` helpers.

## Install with HACS

1. In HACS, open **Integrations**.
2. Select the three-dot menu → **Custom repositories**.
3. Add `https://github.com/Vinsinity/home-assistant-hydroponic-system` as an **Integration**.
4. Search for **Hydroponic System** and download it.
5. Restart Home Assistant.
6. Add **Hydroponic System** from Settings → Devices & services.

The **Hydroponic System** panel is registered automatically. Monitoring through existing Home Assistant entities requires no YAML or SSH access after installation. Direct local I2C still requires the host to expose the selected `/dev/i2c-N` device to Home Assistant Core.

## Manual development install

Copy `custom_components/hydroponic_system` into Home Assistant's `config/custom_components` directory, restart Home Assistant, and add the integration from Settings → Devices & services.

The profile editors, entity mappings, grow journal, and Grow Assistant are intentionally separate from the control engine. Saving a profile, selecting a stage, adding a journal event, generating an AI report, or mapping equipment in version 0.32.0 does not operate equipment.

Grow Assistant requires a Home Assistant integration that exposes an `ai_task` entity (for example, a supported local or cloud AI provider). Model choice and API credentials remain in that provider's Home Assistant configuration. Hydroponic System sends no LLM tools, service-call access, or device-control API with the task.

## Journal durability

The integration writes cultivation records, their plant/system snapshots, and append-only events to the primary Home Assistant storage document and a checksummed recovery document. Completed cultivations remain in the archive when another cultivation starts. The Journal tab can also download the complete journal and current Plant Library as checksummed JSON.

These protections cover application errors and accidental replacement. They cannot protect against loss of the entire storage device, so keep regular Home Assistant backups and download the journal JSON to another device periodically.

## Raspberry Pi 5 and native Atlas I2C

The safest migration is a second microSD card:

1. Shut the Raspberry Pi down completely and label the existing MyCodo card. Do not erase it.
2. Flash the Raspberry Pi 5 Home Assistant OS image to a different microSD card.
3. Keep the InterLink i3 and probes physically connected, then boot the new HAOS card.
4. Enable I2C in HAOS by adding `dtparam=i2c1=on` and `dtparam=i2c_arm=on` to `config.txt`.
5. Load the `i2c-dev` and `i2c-bcm2708` host modules as documented by Home Assistant OS.
6. Install Hydroponic System and open Hydroponic System → Setup → Hardware.

If `/dev/i2c-1` is not available to Home Assistant Core, the integration remains usable and reports the exact diagnostic instead of failing setup. The old installation can be restored by powering down and reinserting the untouched MyCodo microSD card.
