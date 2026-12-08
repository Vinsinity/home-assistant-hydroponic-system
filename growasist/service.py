"""Home Assistant-independent cultivation and journal application service."""

from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime
from zoneinfo import ZoneInfo
import hashlib
import math
import re
import secrets
from threading import RLock
import time
from typing import Any

from custom_components.hydroponic_system.const import (
    DEFAULT_DOSING_POLICY,
    STAGE_ORDER,
)
from custom_components.hydroponic_system.grow_profile import normalize_system_profile
from custom_components.hydroponic_system.grow_profile_catalog import (
    GROW_PROFILE_SCHEMA_VERSION,
    grow_profile_plan,
    grow_profile_snapshot,
    normalize_grow_profile_record,
)
from custom_components.hydroponic_system.journal import (
    active_cultivation,
    append_event,
    cultivation_summaries,
    finish_cultivation,
    make_event,
    new_cultivation,
    normalize_user_event_values,
    select_stage,
    start_cultivation,
    utc_now,
)
from custom_components.hydroponic_system.nutrient_catalog import (
    program_matches_environment,
)
from custom_components.hydroponic_system.plant_catalog import (
    cultivation_plant_snapshot,
    make_custom_plant_record,
    normalize_plant_identity_record,
)

from . import __version__, build_info
from .discovery import NetworkDiscovery
from .hardware_gateway import I2CHardwareGateway
from .nutrient_inventory import (
    normalize_nutrient_inventory,
    normalize_nutrient_record,
)
from .storage import GrowAsistStore
from .features import GrowFeatures
from .atlas_catalog import ATLAS_DRIVERS


STAGE_LABELS = {
    "clone": "Klon / Köklendirme",
    "germination": "Çimlenme",
    "early_veg": "Erken Veg",
    "veg": "Ana Veg (Gelişim)",
    "pre_flower": "Ön Çiçeklenme (Stretch)",
    "early_bloom": "Erken Bloom",
    "bloom": "Ana Bloom (Peak)",
    "late_bloom": "Geç Bloom (Olgunlaşma)",
    "flush": "Flush (Temizlik)",
    "darkness": "Karanlık (48s)",
    "harvest": "Hasat / Kurutma",
}

_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
_HARDWARE_DRIVERS = {
    "waveshare_motor_hat",
    "pca9685_generic",
    "atlas_do",
    "atlas_ph",
    "atlas_ec",
    "atlas_rtd",
}
_HARDWARE_DRIVERS.update(ATLAS_DRIVERS)


def _network_identity_anchor(item: dict[str, Any]) -> str:
    mac = "".join(character for character in str(item.get("mac") or "").upper() if character.isalnum())
    return f"mac:{mac}" if len(mac) == 12 else f"id:{str(item.get('id') or '')}"


def _same_network_device(left: dict[str, Any], right: dict[str, Any]) -> bool:
    left_anchor = _network_identity_anchor(left)
    right_anchor = _network_identity_anchor(right)
    if left_anchor.startswith("mac:") and left_anchor == right_anchor:
        return True
    return bool(left.get("host") and left.get("host") == right.get("host"))


def _normalize_network_record(item: dict[str, Any]) -> None:
    """Backfill discovery v3 fields while retaining historical sightings."""
    if item.get("protocol") == "network_neighbor" and item.get("identity_source") != "user_confirmed":
        item["oui_manufacturer"] = item.get("manufacturer", "")
        item["vendor"] = "Unknown"
        item["model"] = ""
        item["name"] = "Ağ cihazı · " + str(item.get("host", ""))
        item["identity_source"] = "network_module"
        item["category"] = "unknown"
    vendor = str(item.get("vendor") or "Unknown")
    known_iot = vendor in {"Shelly", "Tuya", "TP-Link / Tapo", "Dreo", "Matter"}
    item.setdefault("manufacturer", "")
    item.setdefault("hostname", "")
    item.setdefault("ports", [item["port"]] if item.get("port") else [])
    item.setdefault("discovery_methods", [item.get("source") or item.get("protocol") or "legacy_scan"])
    item.setdefault("identity_confidence", 75 if item.get("supported") else 60 if known_iot else 45 if vendor != "Unknown" else 20)
    item.setdefault("category", "grow_iot" if known_iot else "other" if vendor != "Unknown" else "unknown")
    item.setdefault("evidence", ["Önceki keşif kaydı"])
    item.setdefault("adapter_available", False)
    item.setdefault("mac_local", False)


def _bounded_number(value: Any, default: Any, low: float, high: float, integer: bool = False) -> int | float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        number = float(default)
    if not math.isfinite(number):
        number = float(default)
    number = max(low, min(high, number))
    return int(round(number)) if integer else round(number, 3)


def _text(value: Any, maximum: int, fallback: str = "") -> str:
    return str(value if value not in (None, "") else fallback).strip()[:maximum]


def _required_number(
    value: Any, *, field: str, low: float, high: float, integer: bool = False
) -> int | float:
    try:
        number = float(value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"{field} sayı olmalı") from error
    if not math.isfinite(number) or not low <= number <= high:
        raise ValueError(f"{field} {low:g}–{high:g} arasında olmalı")
    return int(round(number)) if integer else number


class GrowAsistService(GrowFeatures):
    """Serialize state mutations and expose product-level operations."""

    def __init__(self, store: GrowAsistStore) -> None:
        self.store = store
        self._mutation_lock = RLock()
        self._hardware_lock = RLock()
        self._calibration_runs: dict[str, dict[str, Any]] = {}
        self._init_features()

    def _local_date(self, value: Any, *, field: str = "Tarih") -> str:
        """Accept a real local date, but never a future journal date."""
        tracking = self.store.load_state()['tracking']
        area = tracking['areas'][tracking['single_area_id']]
        today = datetime.now(ZoneInfo(area['timezone'])).date()
        text = str(value or today.isoformat())
        try:
            parsed = date.fromisoformat(text)
        except ValueError as error:
            raise ValueError(f"{field} YYYY-MM-DD olmalı") from error
        if parsed > today:
            raise ValueError(f"{field} gelecekte olamaz")
        return parsed.isoformat()

    def bootstrap(self, *, lite: bool = False) -> dict[str, Any]:
        """Return the authenticated standalone UI bootstrap payload."""
        state = self.store.load_state()
        for group in ("candidates", "devices"):
            for device in state.get("device_registry", {}).get(group, {}).values():
                _normalize_network_record(device)
        active = active_cultivation(state)
        info = build_info()
        payload = {
            "service": "growasist-core",
            "version": __version__,
            "build": info,
            "mode": "standalone",
            "engine_enabled": bool(state.get("engine_enabled", False)),
            "active_stage": state.get("active_stage"),
            "active_cultivation": deepcopy(active),
            "cultivations": cultivation_summaries(state),
            "events": deepcopy(state.get("events", [])[-150:]),
            "grow_profiles": deepcopy(state.get("grow_profiles", {})),
            "nutrient_inventory": deepcopy(state.get("nutrient_inventory", {})),
            "system_profile": deepcopy(state.get("system_profile", {})),
            "hardware": deepcopy(state.get("hardware", {})),
            "assistant_settings": deepcopy(state.get("assistant_settings", {})),
            "device_registry": deepcopy(state.get("device_registry", {})),
            "i2c_registry": deepcopy(state.get("i2c_registry", {})),
            "automation": deepcopy(state.get("automation", {})),
            "alarms": deepcopy(state.get("alarms", {})),
            "stage_labels": STAGE_LABELS,
            "storage": self.store.health(),
            **self.feature_bootstrap(state),
        }
        if lite:
            payload.pop("support_catalog", None)
        else:
            payload["plant_catalog"] = deepcopy(state.get("plant_catalog", {}))
            payload["nutrient_catalog"] = deepcopy(state.get("nutrient_catalog", {}))
        return payload

    @staticmethod
    def _selected_plant(
        state: dict[str, Any], payload: dict[str, Any]
    ) -> dict[str, Any]:
        catalog = state.setdefault("plant_catalog", {})
        records = catalog.setdefault("records", {})
        plant_id = str(payload.get("plant_id") or "").strip().lower()
        if plant_id:
            selected = records.get(plant_id)
            if selected is None:
                raise ValueError("Seçilen bitki bulunamadı")
            return selected

        species = str(payload.get("plant_species") or "").strip()
        if not species:
            raise ValueError("Bitki türü seçin veya yazın")
        selected = next(
            (
                item
                for item in records.values()
                if species.casefold()
                in {
                    str(item.get("name") or "").casefold(),
                    str(item.get("english_name") or "").casefold(),
                    str(item.get("botanical_name") or "").casefold(),
                    *(str(alias).casefold() for alias in item.get("aliases", [])),
                }
            ),
            None,
        )
        if selected is not None:
            return selected
        custom_id = "custom_" + hashlib.sha256(
            species.casefold().encode("utf-8")
        ).hexdigest()[:16]
        selected = make_custom_plant_record(custom_id, species)
        records[custom_id] = selected
        catalog.setdefault("order", []).append(custom_id)
        return selected

    @staticmethod
    def _selected_grow_profile(
        state: dict[str, Any], payload: dict[str, Any]
    ) -> dict[str, Any]:
        catalog = state.get("grow_profiles", {})
        records = catalog.get("records", {}) if isinstance(catalog, dict) else {}
        profile_id = str(payload.get("grow_profile_id") or "").strip().lower()
        if not profile_id:
            raise ValueError("Yetiştirme profili seçin")
        profile = records.get(profile_id)
        if not isinstance(profile, dict):
            raise ValueError("Seçilen yetiştirme profili bulunamadı")
        return profile

    @staticmethod
    def _genetics(
        state: dict[str, Any], selected_plant: dict[str, Any], payload: dict[str, Any],
        *, require_growth_type: bool = True,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        catalog = state.get("plant_catalog", {})
        breeders = catalog.get("breeders", {})
        growth_types = {
            str(item.get("id")): item
            for item in selected_plant.get("growth_types", [])
            if isinstance(item, dict) and item.get("id")
        }
        cultivars = {
            str(item.get("id")): item
            for item in selected_plant.get("cultivars", [])
            if isinstance(item, dict) and item.get("id") and item.get("active", True)
        }
        cultivar_id = str(payload.get("cultivar_id") or "").strip().lower()
        cultivar = cultivars.get(cultivar_id) if cultivar_id else None
        if cultivar_id and cultivar is None:
            raise ValueError("Seçilen çeşit kütüphanede bulunamadı")

        growth_type_id = str(payload.get("growth_type") or "").strip().lower()
        breeder_id = str(payload.get("breeder_id") or "").strip().lower()
        custom_cultivar = str(payload.get("cultivar") or "").strip()[:96]
        if cultivar:
            growth_type_id = str(cultivar.get("growth_type") or growth_type_id)
            breeder_id = str(cultivar.get("breeder_id") or breeder_id)
        if require_growth_type and selected_plant.get("category") == "cannabis" and not growth_type_id:
            raise ValueError("Cannabis için Photoperiod veya Autoflower seçin")

        growth_type = growth_types.get(growth_type_id) if growth_type_id else None
        if growth_type_id and growth_type is None:
            raise ValueError("Seçilen büyüme tipi bulunamadı")
        breeder = breeders.get(breeder_id) if breeder_id else None
        if breeder_id and breeder is None:
            raise ValueError("Seçilen üretici veya tohum bankası bulunamadı")

        cultivar_snapshot = deepcopy(
            cultivar
            or {
                "id": "",
                "name": custom_cultivar,
                "growth_type": growth_type_id,
                "breeder_id": breeder_id,
                "built_in": False,
            }
        )
        identity = {
            "cultivar_id": str(cultivar_snapshot.get("id") or ""),
            "cultivar": str(cultivar_snapshot.get("name") or custom_cultivar),
            "growth_type": growth_type_id,
            "breeder_id": breeder_id,
            "breeder_name": str(breeder.get("name") or "") if breeder else "",
            "source": str(payload.get("source") or "")[:160],
        }
        snapshot = {
            "growth_type": deepcopy(growth_type or {}),
            "breeder": deepcopy(breeder or {}),
            "cultivar": cultivar_snapshot,
            "source": identity["source"],
        }
        return identity, snapshot

    @staticmethod
    def _cultivation_iot_snapshot(state: dict[str, Any]) -> dict[str, Any]:
        """Freeze approved IoT identities without discovery noise or credentials."""
        registry = state.get("device_registry", {})
        devices = registry.get("devices", {}) if isinstance(registry, dict) else {}
        safe_keys = (
            "id", "name", "vendor", "manufacturer", "model", "generation",
            "firmware", "protocol", "role", "capabilities", "supported",
            "verified", "connection_status",
        )
        records = []
        for device_id, value in devices.items():
            if not isinstance(value, dict):
                continue
            record = {
                key: deepcopy(value[key]) for key in safe_keys if key in value
            }
            record["id"] = str(record.get("id") or device_id)[:128]
            records.append(record)
        records.sort(key=lambda item: item["id"])
        return {"schema_version": 1, "devices": records}

    @staticmethod
    def _cultivation_i2c_snapshot(state: dict[str, Any]) -> dict[str, Any]:
        """Freeze approved local hardware, excluding volatile scan candidates."""
        hardware = state.get("hardware", {})
        return {
            "schema_version": 1,
            "i2c_bus": int(hardware.get("i2c_bus", 1)),
            "poll_interval": int(hardware.get("poll_interval", 30)),
            "device_assignments": deepcopy(hardware.get("device_assignments", [])),
        }

    def start_cultivation(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Create one cultivation and its immutable lifecycle events."""
        with self._mutation_lock:
            state = self.store.load_state()
            from .tracking import _tracking, _circuit
            tracking = _tracking(state)
            self._check_area_context(state, payload)
            if active_cultivation(state) is not None:
                raise ValueError("Bu alanda zaten aktif bir döngü var; önce onu tamamlayın")
            area = tracking['areas'][tracking['single_area_id']]
            environment_id = tracking['single_environment_id']
            for key in ('circuit_id', 'environment_id', 'expected_environment_id'):
                if payload.get(key) and payload[key] != environment_id:
                    raise ValueError('Yetiştirme ayarları kimliği uyuşmuyor; ekranı yenileyin')
            environment = _circuit(tracking, environment_id, active=True)
            if environment:
                payload = {**payload, "growing_method": environment["growing_method"],
                    "growing_medium": environment["growing_medium"], "circuit_id": environment_id,
                    "system_volume_l": environment.get("working_volume_l", 0)}
            start_date = self._local_date(
                payload.get("start_date"), field="Başlangıç tarihi"
            )

            tracking_mode = payload.get("tracking_mode", "profile")
            if tracking_mode not in ("journal", "profile"):
                raise ValueError("Geçersiz döngü takip biçimi")
            journal_only = tracking_mode == "journal"
            selected_plant = self._selected_plant(state, payload)
            selected_grow_profile = {} if journal_only else self._selected_grow_profile(state, payload)
            genetics_identity, genetics_snapshot = self._genetics(
                state, selected_plant, payload, require_growth_type=not journal_only
            )
            system = normalize_system_profile(state.get("system_profile"))
            if area:
                system["cabin"] = {**deepcopy(area.get("dimensions", {})), "name": area["name"], "location": area.get("location", "")}
                system["lighting"] = deepcopy(area.get("lights", [{}])[0]) if area.get("lights") else {}
                system["lights"] = deepcopy(area.get("lights", []))
            growing_method = str(
                payload.get("growing_method")
                or system.get("system", {}).get("growing_method")
                or "RDWC"
            )[:64]
            growing_medium = str(
                payload.get("growing_medium")
                or system.get("system", {}).get("growing_medium")
                or ""
            )[:96]
            if environment:
                system["system"].update(growing_method=growing_method, growing_medium=growing_medium,
                    system_volume_l=environment.get("working_volume_l", 0), reservoir_volume_l=environment.get("reservoir_volume_l", 0))
            tracked_ids = payload.get("tracked_plant_ids", [])
            if not isinstance(tracked_ids, list):
                raise ValueError("Seçilen bitkiler liste olmalı")
            tracked_count = len(tracked_ids)
            if "tracked_plant_ids" in payload and payload.get("register_plants") is False and not tracked_count:
                raise ValueError("En az bir kayıtlı bitki seçin veya yeni bitki kaydını açın")
            identity_count = payload.get("plant_count", 1)
            if tracked_count:
                extra = _required_number(payload.get("plant_count", 1), field="Yeni bitki sayısı", low=1, high=10000, integer=True) if payload.get("register_plants") is True else 0
                identity_count = tracked_count + extra
            catalog = state.get("nutrient_catalog", {})
            selected_program_id = _text(
                payload.get("nutrient_set_id") or payload.get("nutrient_program_id"),
                128,
            )
            selected_program = catalog.get("programs", {}).get(selected_program_id)
            program_scope = _text(
                payload.get("nutrient_set_scope")
                or payload.get("nutrient_program_scope"),
                16,
                "core",
            ).casefold()
            if program_scope not in {"core", "complete"}:
                raise ValueError("Besin ürün kapsamı core veya complete olmalıdır")
            if selected_program_id and not isinstance(selected_program, dict):
                raise ValueError("Seçilen besin ürün seti bulunamadı")
            if selected_program and not program_matches_environment(
                selected_program, growing_method, growing_medium
            ):
                raise ValueError("Seçilen besin ürün seti yetiştirme ortamıyla uyumlu değil")

            selected_catalog_ids: list[str] = []
            if selected_program:
                selected_catalog_ids.extend(selected_program.get("core_product_ids", []))
                if program_scope == "complete":
                    selected_catalog_ids.extend(selected_program.get("optional_product_ids", []))
                selected_catalog_ids = list(dict.fromkeys(selected_catalog_ids))

            fluid_records = {
                str(item_id): item
                for item_id, item in state.get("nutrient_inventory", {}).get("records", {}).items()
                if isinstance(item, dict)
                and not item.get("required")
                and item.get("category") not in {"ph", "ph_up", "ph_down"}
            }
            requested_nutrients = payload.get("nutrient_ids", [])
            if not isinstance(requested_nutrients, list):
                raise ValueError("Besin ürünleri liste olarak gönderilmelidir")
            if selected_program:
                local_id_by_catalog = {
                    str(item.get("catalog_id")): local_id
                    for local_id, item in fluid_records.items()
                    if item.get("catalog_id")
                }
                nutrient_ids = [
                    local_id_by_catalog[catalog_id]
                    for catalog_id in selected_catalog_ids
                    if catalog_id in local_id_by_catalog
                ]
            else:
                nutrient_ids = list(dict.fromkeys(
                    str(item) for item in requested_nutrients if isinstance(item, str)
                ))
            unknown_nutrients = [item for item in nutrient_ids if item not in fluid_records]
            if unknown_nutrients:
                raise ValueError("Seçilen besin ürünü katalogda bulunamadı")
            nutrient_products = (
                [
                    deepcopy(catalog.get("products", {})[catalog_id])
                    for catalog_id in selected_catalog_ids
                    if catalog_id in catalog.get("products", {})
                ]
                if selected_program
                else [deepcopy(fluid_records[item]) for item in nutrient_ids]
            )
            catalog_program_name = (
                str(selected_program.get("name") or "") if selected_program else ""
            )
            nutrient_program = str(
                catalog_program_name
                or payload.get("nutrient_program")
                or " · ".join(str(item.get("name") or "") for item in nutrient_products)
            )[:160]
            stage_snapshot: dict[str, dict[str, list[str]]] = {}
            if selected_program:
                local_by_catalog = {
                    str(item.get("catalog_id")): str(item.get("id"))
                    for item in fluid_records.values()
                    if item.get("catalog_id") and item.get("id")
                }
                for stage, stage_products in selected_program.get("stages", {}).items():
                    stage_catalog_ids = list(stage_products.get("core_product_ids", []))
                    if program_scope == "complete":
                        stage_catalog_ids.extend(stage_products.get("optional_product_ids", []))
                    stage_catalog_ids = [
                        item for item in dict.fromkeys(stage_catalog_ids)
                        if item in selected_catalog_ids
                    ]
                    stage_snapshot[str(stage)] = {
                        "catalog_product_ids": stage_catalog_ids,
                        "nutrient_ids": [
                            local_by_catalog[item]
                            for item in stage_catalog_ids
                            if item in local_by_catalog
                        ],
                    }
            identity = {
                "plant_id": selected_plant["id"],
                "grow_profile_id": selected_grow_profile.get("id", ""),
                "grow_profile_name": selected_grow_profile.get("name", ""),
                "plant_species": selected_plant["name"],
                "botanical_name": selected_plant.get("botanical_name", ""),
                "plant_count": identity_count,
                "growing_method": growing_method,
                "growing_medium": growing_medium,
                "reservoir_volume_l": payload.get(
                    "reservoir_volume_l",
                    system.get("system", {}).get("reservoir_volume_l", 0),
                ),
                "system_volume_l": payload.get(
                    "system_volume_l",
                    system.get("system", {}).get("system_volume_l", 0),
                ),
                "photoperiod": "" if journal_only else "profile",
                "nutrient_program": nutrient_program,
                "notes": str(payload.get("notes") or "")[:4000],
                **genetics_identity,
            }
            # A journal-only cycle records actual stages without inventing targets
            # or planned durations. Existing profile cycles keep their snapshots.
            plan = ([{"stage": stage} for stage in STAGE_ORDER] if journal_only
                    else grow_profile_plan(selected_grow_profile))
            plant_snapshot = cultivation_plant_snapshot(
                selected_plant,
                genetics_snapshot.get("cultivar"),
                catalog_version=str(
                    state.get("plant_catalog", {}).get("catalog_version") or ""
                ),
            )
            cultivation = new_cultivation(
                name=str(payload.get("name") or "")[:80],
                start_date=start_date,
                identity=identity,
                plan=plan,
                system_snapshot=system,
                plant_snapshot=plant_snapshot,
                grow_profile_snapshot={} if journal_only else grow_profile_snapshot(selected_grow_profile),
                genetics_snapshot=genetics_snapshot,
                iot_snapshot=self._cultivation_iot_snapshot(state),
                i2c_snapshot=self._cultivation_i2c_snapshot(state),
                nutrient_program_snapshot={
                    "name": nutrient_program,
                    "nutrient_ids": nutrient_ids,
                    "products": nutrient_products,
                    "set_id": selected_program_id,
                    "program_id": selected_program_id,
                    "brand_id": (
                        str(selected_program.get("brand_id") or "")
                        if selected_program else ""
                    ),
                    "brand": (
                        str(selected_program.get("brand") or "")
                        if selected_program else ""
                    ),
                    "line": (
                        str(selected_program.get("line") or "")
                        if selected_program else ""
                    ),
                    "scope": program_scope if selected_program else "manual",
                    "catalog_product_ids": selected_catalog_ids,
                    "stages": stage_snapshot,
                    "catalog_version": str(catalog.get("catalog_version") or ""),
                    "source_url": (
                        str(selected_program.get("source_url") or "")
                        if selected_program else ""
                    ),
                    "dose_plan_included": False,
                    "source": "catalog_product_set" if selected_program else "standalone_grow_start",
                },
                initial_stage=str(payload.get("initial_stage") or "") or None,
                cultivation_id=payload.get("cultivation_id"),
            )
            cultivation["environment_id"] = environment_id
            cultivation["tracking_mode"] = tracking_mode
            cultivation["environment_snapshot"] = deepcopy(environment)
            cultivation["area_id"] = area.get("id", "")
            cultivation["area_snapshot"] = deepcopy(area)
            start_cultivation(state, cultivation, created_by="standalone_ui")
            from .tracking import TrackingService
            TrackingService(self.store).register_cultivation_plants(state, cultivation, payload)
            saved = self.store.save_state(state)
            return deepcopy(saved["cultivations"]["records"][cultivation["id"]])

    def assign_cultivation_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Assign or update the grow profile and stage on the active cultivation."""
        with self._mutation_lock:
            state = self.store.load_state()
            cultivation = active_cultivation(state)
            if cultivation is None:
                raise ValueError("Aktif bir yetiştirme döngüsü bulunamadı")
            cid = str(payload.get("cultivation_id") or cultivation["id"])
            if cid != cultivation["id"]:
                raise ValueError("Yalnızca aktif döngünün profili güncellenebilir")
            profile = self._selected_grow_profile(state, payload)
            plan = grow_profile_plan(profile)
            cultivation["grow_profile_snapshot"] = deepcopy(profile)
            cultivation["plan"] = plan
            cultivation["tracking_mode"] = "profile"
            cultivation.setdefault("identity", {})["grow_profile_id"] = profile["id"]
            requested_stage = str(payload.get("stage") or payload.get("initial_stage") or "").strip()
            valid_stages = [s["stage"] for s in plan if isinstance(s, dict) and s.get("stage")]
            if requested_stage:
                if requested_stage not in valid_stages:
                    raise ValueError("Seçilen aşama bu profilde etkin değil")
                cultivation["active_stage"] = requested_stage
                state["active_stage"] = requested_stage
            elif not cultivation.get("active_stage") or cultivation.get("active_stage") not in valid_stages:
                first_stage = valid_stages[0] if valid_stages else "veg"
                cultivation["active_stage"] = first_stage
                state["active_stage"] = first_stage
            saved = self.store.save_state(state)
            return deepcopy(saved["cultivations"]["records"][cultivation["id"]])

    def append_journal_event(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Append one user event; no update or delete operation exists."""
        with self._mutation_lock:
            state = self.store.load_state()
            cultivation_id = str(payload.get("cultivation_id") or "")
            cultivation = (state.get("cultivations", {}).get("records", {}).get(cultivation_id)
                           if cultivation_id else active_cultivation(state))
            if "cultivation_id" in payload and not cultivation_id:
                cultivation = None
            if cultivation_id and cultivation is None:
                raise ValueError("Yetiştirme bulunamadı")
            event_type = str(payload.get("type") or "user_note")
            note = str(payload.get("note") or "").strip()
            if event_type != "photo" and not note:
                raise ValueError("Günlük notu boş olamaz")
            from .journal_workflows import scope_for
            scope, when = scope_for(state, {**payload, "cultivation_id": cultivation["id"] if cultivation else ""})
            event = make_event(
                event_type=event_type,
                cultivation_id=cultivation["id"] if cultivation else None,
                local_date=when["local_date"],
                note=note,
                data={**normalize_user_event_values(event_type, payload.get("values")),
                      **scope, "timezone": when["timezone"], "time_precision": when["time_precision"]},
                source="user",
                created_by="standalone_ui",
                event_id=payload.get("event_id"),
            )
            event["occurred_at"] = when["occurred_at"]
            append_event(state, event)
            if cultivation:
                cultivation["updated_at"] = event["created_at"]
            saved = self.store.save_state(state)
            return deepcopy(next(item for item in saved["events"] if item["id"] == event["id"]))

    @staticmethod
    def _check_area_context(state, payload, *, cycle=False):
        area_id = state.get("tracking", {}).get("selected_area_id", "")
        if "expected_area_id" in payload and payload["expected_area_id"] != area_id:
            raise ValueError("Yetiştirme alanı kimliği uyuşmuyor; ekranı yenileyin")
        if cycle and "cultivation_id" in payload:
            active = active_cultivation(state)
            if not active or active["id"] != payload["cultivation_id"]:
                raise ValueError("Aktif döngü değişti; ekranı yenileyin")

    def select_stage(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Append a valid stage transition to the active cultivation."""
        with self._mutation_lock:
            state = self.store.load_state()
            self._check_area_context(state, payload, cycle=True)
            cultivation = active_cultivation(state)
            if cultivation is None:
                raise ValueError("Aşama değiştirmek için aktif yetiştirme gerekli")
            stage = str(payload.get("stage") or "")
            allowed = {str(item.get("stage")) for item in cultivation.get("plan", [])}
            if stage not in allowed:
                raise ValueError("Bu aşama yetiştirme planında etkin değil")
            select_stage(
                state,
                stage,
                local_date=self._local_date(payload.get("local_date")),
                created_by="standalone_ui",
            )
            saved = self.store.save_state(state)
            return {
                "active_stage": saved.get("active_stage"),
                "cultivation": deepcopy(active_cultivation(saved)),
            }

    def finish_cultivation(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Archive the active cultivation without deleting its events."""
        with self._mutation_lock:
            state = self.store.load_state()
            self._check_area_context(state, payload, cycle=True)
            cultivation = active_cultivation(state)
            if cultivation is None:
                raise ValueError("There is no active cultivation")
            from .tracking import TrackingService, _when
            zone = state.get("tracking", {}).get("areas", {}).get(cultivation.get("area_id"), {}).get("timezone", "Europe/Istanbul")
            when = _when({"occurred_at": payload.get("occurred_at")} if payload.get("occurred_at") else {}, zone)
            finish_day = when["local_date"] if payload.get("occurred_at") else self._local_date(payload.get("local_date"))
            last_stage_day = max([cultivation["start_date"], *[t.get("date", "") for t in cultivation.get("transitions", [])]])
            if finish_day < last_stage_day:
                raise ValueError("Döngü bitişi başlangıçtan veya son aşama geçişinden önce olamaz")
            outcomes = payload.get("plant_outcomes", [])
            if not isinstance(outcomes, list) or any(not isinstance(o, dict) for o in outcomes):
                raise ValueError("Bitki sonuçları liste olmalı")
            seen = set()
            for outcome in outcomes:
                plant_id = outcome.get("plant_id")
                plant = state.get("tracking", {}).get("plants", {}).get(plant_id, {})
                if plant_id in seen or plant.get("cultivation_id") != cultivation["id"]:
                    raise ValueError("Bitki sonucu bu döngünün güncel bitkileriyle uyuşmuyor")
                seen.add(plant_id)
                if outcome.get("outcome") != "continue":
                    self.journal.apply("harvest", {**outcome, "occurred_at": when["occurred_at"]}, _state=state)
            TrackingService(self.store).finish_cultivation_plants(
                state, cultivation["id"], occurred_at=when["occurred_at"]
            )
            self.journal.close_related_tasks(state, when, cultivation_id=cultivation["id"])
            result = finish_cultivation(
                state,
                local_date=finish_day,
                created_by="standalone_ui",
                occurred_at=when["occurred_at"],
            )
            self.store.save_state(state)
            return deepcopy(result)

    def update_grow_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Create or update one independent, user-owned grow profile."""
        with self._mutation_lock:
            state = self.store.load_state()
            catalog = state.setdefault(
                "grow_profiles",
                {
                    "schema_version": GROW_PROFILE_SCHEMA_VERSION,
                    "order": [],
                    "records": {},
                },
            )
            records = catalog.setdefault("records", {})
            profile_id = str(payload.get("profile_id") or "").strip().lower()
            if not _ID_PATTERN.fullmatch(profile_id):
                raise ValueError("Profil kimliği küçük harf, rakam, _ veya - kullanmalı")
            values = payload.get("values")
            if not isinstance(values, dict):
                raise ValueError("Profil kaydı bir nesne olmalı")
            fallback = records.get(profile_id)
            normalized = normalize_grow_profile_record(
                values, profile_id=profile_id, fallback=fallback
            )
            if not normalized["name"]:
                raise ValueError("Profil adı gerekli")
            grow_profile_plan(normalized)
            records[profile_id] = normalized
            order = catalog.setdefault("order", [])
            if profile_id not in order:
                order.append(profile_id)
            active = active_cultivation(state)
            if isinstance(active, dict) and str(active.get("grow_profile_id") or "") == profile_id:
                active["grow_profile_snapshot"] = deepcopy(normalized)
            saved = self.store.save_state(state)
            return deepcopy(saved["grow_profiles"]["records"][profile_id])

    def remove_grow_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Remove one reusable profile without touching cultivation snapshots."""
        with self._mutation_lock:
            state = self.store.load_state()
            catalog = state.setdefault(
                "grow_profiles",
                {
                    "schema_version": GROW_PROFILE_SCHEMA_VERSION,
                    "order": [],
                    "records": {},
                },
            )
            profile_id = str(payload.get("profile_id") or "").strip().lower()
            record = catalog.setdefault("records", {}).pop(profile_id, None)
            if not isinstance(record, dict):
                raise ValueError("Silinecek profil bulunamadı")
            catalog["order"] = [
                item for item in catalog.setdefault("order", []) if item != profile_id
            ]
            self.store.save_state(state)
            return {"id": profile_id, "name": str(record.get("name") or "")}

    def update_plant(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Create or update one plant identity and genetics library record."""
        with self._mutation_lock:
            state = self.store.load_state()
            catalog = state.setdefault("plant_catalog", {})
            records = catalog.setdefault("records", {})
            plant_id = str(payload.get("plant_id") or "").strip().lower()
            if not _ID_PATTERN.fullmatch(plant_id):
                raise ValueError("Bitki kimliği küçük harf, rakam, _ veya - kullanmalı")
            values = payload.get("values")
            if not isinstance(values, dict):
                raise ValueError("Bitki kaydı bir nesne olmalı")
            fallback = records.get(plant_id)
            if fallback is None:
                name = _text(values.get("name"), 96)
                if not name:
                    raise ValueError("Bitki adı gerekli")
                fallback = make_custom_plant_record(plant_id, name)
            normalized = normalize_plant_identity_record(
                values, plant_id=plant_id, fallback=fallback
            )
            records[plant_id] = normalized
            order = catalog.setdefault("order", [])
            if plant_id not in order:
                order.append(plant_id)
            saved = self.store.save_state(state)
            return deepcopy(saved["plant_catalog"]["records"][plant_id])

    def add_catalog_nutrient(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Copy one official catalogue product into the user's inventory."""
        catalog_id = _text(payload.get("catalog_id"), 96)
        if not catalog_id:
            raise ValueError("Katalog ürünü seçilmelidir")
        with self._mutation_lock:
            state = self.store.load_state()
            created, fluid = self._ensure_catalog_fluid(state, catalog_id)
            saved = self.store.save_state(state)
            stored = saved["nutrient_inventory"]["records"][fluid["id"]]
            return {"created": created, "fluid": deepcopy(stored)}

    def _ensure_catalog_fluid(
        self, state: dict[str, Any], catalog_id: str
    ) -> tuple[bool, dict[str, Any]]:
        """Ensure one catalogue product exists locally without saving state."""
        product = state.get("nutrient_catalog", {}).get("products", {}).get(catalog_id)
        if not isinstance(product, dict):
            raise ValueError("Katalog ürünü bulunamadı")
        inventory = state.setdefault(
            "nutrient_inventory", normalize_nutrient_inventory(None)
        )
        records = inventory.setdefault("records", {})
        existing = next(
            (
                item for item in records.values()
                if isinstance(item, dict) and item.get("catalog_id") == catalog_id
            ),
            None,
        )
        if existing is not None:
            return False, existing
        fluid_id = f"nut_{hashlib.sha256(catalog_id.encode()).hexdigest()[:20]}"
        name = str(product.get("name") or catalog_id)
        lowered = name.casefold()
        ph_direction = ""
        if product.get("category") == "ph":
            ph_direction = "down" if any(word in lowered for word in ("down", "min")) else "up"
        raw = {
            key: deepcopy(product.get(key))
            for key in (
                "name", "brand", "category", "line", "part", "npk",
                "phase", "medium", "form", "input_type", "description",
                "source_url", "verified_on", "official",
            )
        }
        raw.update({
            "id": fluid_id,
            "catalog_id": catalog_id,
            "ph_direction": ph_direction,
            "required": False,
        })
        normalized = normalize_nutrient_record(raw)
        records[fluid_id] = normalized
        order = inventory.setdefault("order", [])
        if fluid_id not in order:
            order.append(fluid_id)
        return True, normalized

    def add_nutrient_program(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Copy a catalogue program's product set into the user's library atomically."""
        program_id = _text(payload.get("program_id"), 128)
        scope = _text(payload.get("scope"), 16, "core").casefold()
        if not program_id:
            raise ValueError("Besin programı seçilmelidir")
        if scope not in {"core", "complete"}:
            raise ValueError("Program kapsamı core veya complete olmalıdır")
        with self._mutation_lock:
            state = self.store.load_state()
            program = state.get("nutrient_catalog", {}).get("programs", {}).get(program_id)
            if not isinstance(program, dict):
                raise ValueError("Besin programı bulunamadı")
            catalog_ids = list(program.get("core_product_ids", []))
            if scope == "complete":
                catalog_ids.extend(program.get("optional_product_ids", []))
            added: list[dict[str, Any]] = []
            existing: list[dict[str, Any]] = []
            for catalog_id in dict.fromkeys(catalog_ids):
                created, fluid = self._ensure_catalog_fluid(state, str(catalog_id))
                (added if created else existing).append(deepcopy(fluid))
            saved = self.store.save_state(state)
            saved_by_id = saved["nutrient_inventory"]["records"]
            return {
                "program_id": program_id,
                "scope": scope,
                "added": [deepcopy(saved_by_id[item["id"]]) for item in added],
                "existing": [deepcopy(saved_by_id[item["id"]]) for item in existing],
            }

    def update_nutrient_inventory(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Persist owned products independently from plants, profiles and hardware."""
        with self._mutation_lock:
            state = self.store.load_state()
            raw = payload
            if "dosing_fluids" in payload and "products" not in payload:
                raw = {"products": payload["dosing_fluids"]}
            inventory = normalize_nutrient_inventory(raw)
            fluid_ids = set(inventory["records"])
            assigned_ids = {
                str(channel.get("fluid_id"))
                for assignment in state.get("hardware", {}).get("device_assignments", [])
                if isinstance(assignment, dict)
                for channel in assignment.get("channels", [])
                if isinstance(channel, dict)
                and channel.get("fluid_id") not in {None, "", "unassigned"}
            } | {
                str(assignment.get("fluid_id"))
                for assignment in state.get("hardware", {}).get("device_assignments", [])
                if isinstance(assignment, dict)
                and assignment.get("driver") in {"atlas_pmp", "atlas_pmpl"}
                and assignment.get("fluid_id") not in {None, "", "unassigned"}
            }
            missing = sorted(assigned_ids - fluid_ids)
            if missing:
                raise ValueError(
                    "Silmeden önce ürünü dozaj pompasından kaldırın: "
                    + ", ".join(missing)
                )
            state["nutrient_inventory"] = inventory
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
            return deepcopy(saved["nutrient_inventory"])

    def save_nutrient_lab_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Persist laboratory-level chemical, elemental, and mixing metadata for a nutrient product."""
        nutrient_id = str(payload.get("nutrient_id") or payload.get("id") or "").strip()
        if not nutrient_id:
            raise ValueError("Besin ürün kimliği gerekli")
        lab = payload.get("lab")
        if not isinstance(lab, dict):
            raise ValueError("Laboratuvar profili sözlük formatında olmalıdır")
        with self._mutation_lock:
            state = self.store.load_state()
            profiles = state.setdefault("nutrient_lab_profiles", {})
            if not isinstance(profiles, dict):
                profiles = {}
                state["nutrient_lab_profiles"] = profiles
            clean_lab = {str(k): v for k, v in lab.items() if v not in (None, "")}
            profiles[nutrient_id] = clean_lab
            self.store.save_state(state)
            return {"nutrient_id": nutrient_id, "lab": deepcopy(clean_lab)}

    def remove_inventory_nutrient(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Remove one product from local nutrient inventory by id or catalog_id."""
        target_id = str(payload.get("id") or "").strip()
        catalog_id = str(payload.get("catalog_id") or "").strip()
        if not target_id and not catalog_id:
            raise ValueError("Silinecek ürün kimliği gerekli")
        with self._mutation_lock:
            state = self.store.load_state()
            records = state.get("nutrient_inventory", {}).get("records", {})
            to_remove = [
                k for k, v in records.items()
                if k == target_id or (catalog_id and str(v.get("catalog_id") or "") == catalog_id)
            ]
            if not to_remove:
                raise ValueError("Ürün envanterde bulunamadı")
            assigned_ids = {
                str(channel.get("fluid_id"))
                for assignment in state.get("hardware", {}).get("device_assignments", [])
                if isinstance(assignment, dict)
                for channel in assignment.get("channels", [])
                if isinstance(channel, dict)
                and channel.get("fluid_id") not in {None, "", "unassigned"}
            } | {
                str(assignment.get("fluid_id"))
                for assignment in state.get("hardware", {}).get("device_assignments", [])
                if isinstance(assignment, dict)
                and assignment.get("driver") in {"atlas_pmp", "atlas_pmpl"}
                and assignment.get("fluid_id") not in {None, "", "unassigned"}
            }
            blocked = [k for k in to_remove if k in assigned_ids]
            if blocked:
                raise ValueError("Silmeden önce ürünü dozaj pompasından kaldırın")
            for k in to_remove:
                records.pop(k, None)
            saved = self.store.save_state(state)
            return {"removed": to_remove, "records": deepcopy(saved["nutrient_inventory"]["records"])}

    @staticmethod
    def _normalize_calibration(value: Any) -> dict[str, Any] | None:
        if not isinstance(value, dict):
            return None
        seconds = _bounded_number(value.get("seconds"), 0, 0, 30)
        volume = _bounded_number(value.get("volume_ml"), 0, 0, 500)
        speed = _bounded_number(value.get("speed"), 100, 20, 100, True)
        if seconds < 1 or volume <= 0:
            return None
        calibration = {
            "seconds": round(float(seconds), 2),
            "volume_ml": round(float(volume), 3),
            "speed": speed,
            "flow_ml_s": round(float(volume) / float(seconds), 5),
            "calibrated_at": _text(value.get("calibrated_at"), 40),
        }
        for key in ("suction_hose_cm", "discharge_hose_cm"):
            if value.get(key) is not None:
                calibration[key] = round(
                    float(_bounded_number(value.get(key), 0, 0, 1000)), 1
                )
        return calibration

    @classmethod
    def _normalize_assignments(cls, value: Any, fluid_ids: set[str]) -> list[dict[str, Any]]:
        if not isinstance(value, list):
            raise ValueError("Donanım atamaları bir liste olmalı")
        result = []
        addresses: set[int] = set()
        bottle_numbers: set[int] = set()
        for raw in value[:32]:
            if not isinstance(raw, dict):
                continue
            try:
                address = int(str(raw.get("address")), 0)
            except (TypeError, ValueError) as error:
                raise ValueError("I²C adresi sayı veya 0x biçiminde olmalı") from error
            driver = str(raw.get("driver") or "")
            if not 0x08 <= address <= 0x77 or driver not in _HARDWARE_DRIVERS:
                raise ValueError("Geçersiz I²C adresi veya sürücüsü")
            if address in addresses:
                raise ValueError(f"0x{address:02X} adresi birden fazla kez kullanılmış")
            addresses.add(address)
            item = {
                "address": address,
                "driver": driver,
                "name": _text(raw.get("name"), 64, f"I²C 0x{address:02X}"),
            }
            if str(driver).startswith("atlas_"):
                if raw.get("temperature_source_id"):
                    item["temperature_source_id"] = _text(raw["temperature_source_id"], 96)
                if raw.get("flow_volume_unit") in {"L", "mL", "gal"}:
                    item["flow_volume_unit"] = raw["flow_volume_unit"]
                if driver in {"atlas_pmp", "atlas_pmpl"}:
                    fluid_id = str(raw.get("fluid_id") or "unassigned")
                    if fluid_id != "unassigned" and fluid_id not in fluid_ids:
                        raise ValueError(f"Bilinmeyen dozaj sıvısı: {fluid_id}")
                    item["fluid_id"] = fluid_id
                    item["daily_limit_ml"] = _bounded_number(raw.get("daily_limit_ml"), 50.0, 0.5, 5000.0)
                    item["bottle_capacity_ml"] = _bounded_number(raw.get("bottle_capacity_ml"), 0.0, 0.0, 50000.0)
                    if raw.get("bottle_remaining_ml") is not None:
                        item["bottle_remaining_ml"] = _bounded_number(raw.get("bottle_remaining_ml"), 0.0, 0.0, 50000.0)
            if driver == "waveshare_motor_hat":
                incoming = {
                    str(channel.get("id") or "").upper(): channel
                    for channel in raw.get("channels", [])
                    if isinstance(channel, dict)
                }
                channels = []
                for channel_id in ("A", "B"):
                    channel = incoming.get(channel_id, {})
                    fluid_id = str(channel.get("fluid_id") or "unassigned")
                    if fluid_id != "unassigned" and fluid_id not in fluid_ids:
                        raise ValueError(f"Bilinmeyen dozaj sıvısı: {fluid_id}")
                    calibration = cls._normalize_calibration(channel.get("calibration"))
                    pump = channel.get("pump") if isinstance(channel.get("pump"), dict) else {}
                    ch_obj: dict[str, Any] = {
                        "id": channel_id,
                        "name": _text(channel.get("name"), 64, f"Motor {channel_id}"),
                        "fluid_id": fluid_id,
                        "daily_limit_ml": _bounded_number(channel.get("daily_limit_ml"), 50.0, 0.5, 5000.0),
                        "bottle_capacity_ml": _bounded_number(channel.get("bottle_capacity_ml"), 0.0, 0.0, 50000.0),
                        "pump": {
                            "catalog_id": _text(pump.get("catalog_id"), 64, "nkp_dcl_s10y"),
                            "brand": _text(pump.get("brand"), 64, "NKP"),
                            "model": _text(pump.get("model"), 64, "NKP-DCL-S10Y"),
                            "pump_type": _text(pump.get("pump_type"), 32, "peristaltic_dc"),
                            "voltage": _bounded_number(pump.get("voltage"), 12, 0, 48),
                            "power_w": _bounded_number(pump.get("power_w"), 5, 0, 100),
                            "current_a": _bounded_number(pump.get("current_a"), 0.417, 0, 20),
                            "flow_min_ml_min": _bounded_number(pump.get("flow_min_ml_min"), 0, 0, 10000),
                            "flow_max_ml_min": _bounded_number(pump.get("flow_max_ml_min"), 0, 0, 10000),
                            "pwm": bool(pump.get("pwm", True)),
                            "reversible": bool(pump.get("reversible", True)),
                            "verified": bool(pump.get("verified", False)),
                        },
                        "calibration": calibration,
                        "calibration_status": "configured" if calibration else "unverified",
                    }
                    bottle_number = channel.get("bottle_number")
                    if bottle_number not in (None, ""):
                        bottle_number = int(_bounded_number(bottle_number, 0, 1, 14, True))
                        if bottle_number in bottle_numbers:
                            raise ValueError(f"Şişe {bottle_number} birden fazla motor kanalına atanmış")
                        bottle_numbers.add(bottle_number)
                        ch_obj["bottle_number"] = bottle_number
                    if channel.get("bottle_remaining_ml") is not None:
                        ch_obj["bottle_remaining_ml"] = _bounded_number(channel.get("bottle_remaining_ml"), 0.0, 0.0, 50000.0)
                    channels.append(ch_obj)
                item["channels"] = channels
            result.append(item)
        return result

    @staticmethod
    def _normalize_dosing_policy(value: Any) -> dict[str, Any]:
        value = value if isinstance(value, dict) else {}
        limits = {
            "nutrient_interval_minutes": (30, 1440, True),
            "mixing_wait_minutes": (5, 180, True),
            "remeasure_wait_minutes": (1, 60, True),
            "ph_interval_minutes": (10, 360, True),
            "ph_deadband": (0.02, 1, False),
            "max_nutrient_dose_ml": (0.1, 500, False),
            "max_ph_dose_ml": (0.1, 50, False),
        }
        result = {}
        for key, (low, high, integer) in limits.items():
            result[key] = _bounded_number(
                value.get(key), DEFAULT_DOSING_POLICY[key], low, high, integer
            )
        result["ph_single_direction"] = True
        result["sequence"] = "nutrients_mix_remeasure_ph"
        return result

    def update_hardware(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Persist local I²C definitions, product references and safety limits."""
        with self._mutation_lock:
            state = self.store.load_state()
            # Accept old clients once, but immediately migrate their product list
            # into the independent inventory instead of storing it in hardware.
            if "dosing_fluids" in payload:
                state["nutrient_inventory"] = normalize_nutrient_inventory(
                    {"products": payload["dosing_fluids"]}
                )
            hardware = deepcopy(state.get("hardware", {}))
            for key in ("i2c_bus", "poll_interval", "device_assignments", "dosing_policy"):
                if key in payload:
                    hardware[key] = deepcopy(payload[key])

            fluid_ids = set(state.get("nutrient_inventory", {}).get("records", {}))

            hardware = {
                "i2c_bus": _bounded_number(hardware.get("i2c_bus"), 1, 0, 255, True),
                "poll_interval": _bounded_number(hardware.get("poll_interval"), 30, 10, 300, True),
                "dosing_policy": self._normalize_dosing_policy(hardware.get("dosing_policy")),
                "device_assignments": self._normalize_assignments(
                    hardware.get("device_assignments", []), fluid_ids
                ),
            }
            # General configuration cannot manufacture a measured calibration.
            previous = state.get("hardware", {})
            if previous.get("i2c_bus", 1) == hardware["i2c_bus"]:
                old_assignments = {item["address"]: item for item in previous.get("device_assignments", [])}
                for item in hardware["device_assignments"]:
                    old = old_assignments.get(item["address"], {})
                    if old.get("driver") != item["driver"]:
                        continue
                    old_channels = {channel["id"]: channel for channel in old.get("channels", [])}
                    for channel in item.get("channels", []):
                        old_channel = old_channels.get(channel["id"], {})
                        if (old_channel.get("calibration_status") == "measured"
                            and channel.get("calibration") == old_channel.get("calibration")
                            and channel.get("pump") == old_channel.get("pump")):
                            channel["calibration_status"] = "measured"
            state["hardware"] = hardware
            from .probe_setup import probe_devices
            probes = probe_devices(state)
            state["probe_setups"] = {key: setup for key, setup in state.get("probe_setups", {}).items()
                                     if key in probes and setup.get("driver") == probes[key]["driver"]}
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
            return deepcopy(saved["hardware"])

    def assign_pump_fluid(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Assign or clear a single pump channel's fluid reference atomically."""
        address = _bounded_number(payload.get("address"), -1, 0, 127, True)
        if address < 0:
            raise ValueError("Geçerli I²C kart adresi belirtilmelidir")
        channel_id = _text(payload.get("channel"), 16).upper()
        fluid_id = _text(payload.get("fluid_id"), 64, "unassigned") or "unassigned"
        with self._mutation_lock:
            state = self.store.load_state()
            if fluid_id != "unassigned" and fluid_id not in (state.get("nutrient_inventory") or {}).get("records", {}):
                raise ValueError("Seçilen sıvı envanterde bulunamadı")
            assignments = deepcopy(state.get("hardware", {}).get("device_assignments", []))
            target = next((item for item in assignments if int(item.get("address", -1)) == address), None)
            if target is None:
                raise ValueError("Motor kartı ataması bulunamadı")
            if isinstance(target.get("channels"), list) and channel_id:
                ch = next((c for c in target["channels"] if str(c.get("id") or "").upper() == channel_id), None)
                if ch is None:
                    raise ValueError(f"Kanal {channel_id} bulunamadı")
                ch["fluid_id"] = fluid_id
            else:
                target["fluid_id"] = fluid_id
        return self.update_hardware({"device_assignments": assignments})

    def update_pump_channel_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Update a motor channel's bottle number, daily mL quota, or bottle stock."""
        address = _bounded_number(payload.get("address"), -1, 0, 127, True)
        if address < 0:
            raise ValueError("Geçerli I²C kart adresi belirtilmelidir")
        channel_id = _text(payload.get("channel"), 16).upper()
        with self._mutation_lock:
            state = self.store.load_state()
            assignments = state.get("hardware", {}).get("device_assignments", [])
            target = next((item for item in assignments if int(item.get("address", -1)) == address), None)
            if target is None:
                raise ValueError("Pompa veya motor kartı ataması bulunamadı")
            holder = target
            if isinstance(target.get("channels"), list) and channel_id:
                ch = next((c for c in target["channels"] if str(c.get("id") or "").upper() == channel_id), None)
                if ch is None:
                    raise ValueError(f"Kanal {channel_id} bulunamadı")
                holder = ch
            elif "bottle_number" in payload:
                raise ValueError("Şişe numarası yalnızca Motor HAT kanalına atanabilir")
            if "bottle_number" in payload:
                raw_number = payload.get("bottle_number")
                bottle_number = (
                    None if raw_number in (None, "")
                    else int(_bounded_number(raw_number, 0, 1, 14, True))
                )
                if bottle_number is not None:
                    for assignment in assignments:
                        for other in assignment.get("channels", []):
                            if other is holder:
                                continue
                            if other.get("bottle_number") == bottle_number:
                                other_name = assignment.get("name") or (
                                    f"I²C 0x{int(assignment.get('address', 0)):02X}"
                                )
                                raise ValueError(
                                    f"Şişe {bottle_number} zaten {other_name} · {other.get('id')} kanalına atanmış"
                                )
                    if holder.get("bottle_number") != bottle_number:
                        state["engine_enabled"] = False
                    holder["bottle_number"] = bottle_number
                else:
                    if holder.get("bottle_number") is not None:
                        state["engine_enabled"] = False
                    holder.pop("bottle_number", None)
            if "daily_limit_ml" in payload:
                holder["daily_limit_ml"] = _bounded_number(payload.get("daily_limit_ml"), 50.0, 0.5, 5000.0)
            if "bottle_capacity_ml" in payload:
                cap = _bounded_number(payload.get("bottle_capacity_ml"), 0.0, 0.0, 50000.0)
                holder["bottle_capacity_ml"] = cap
                if cap <= 0:
                    holder.pop("bottle_remaining_ml", None)
            if "bottle_remaining_ml" in payload:
                if payload["bottle_remaining_ml"] is None:
                    holder.pop("bottle_remaining_ml", None)
                else:
                    holder["bottle_remaining_ml"] = _bounded_number(payload.get("bottle_remaining_ml"), 0.0, 0.0, 50000.0)
            if payload.get("refill") is True:
                cap = float(holder.get("bottle_capacity_ml") or payload.get("bottle_capacity_ml") or 1000.0)
                holder["bottle_capacity_ml"] = cap
                holder["bottle_remaining_ml"] = cap
            self.store.save_state(state)
            return deepcopy(holder)

    def link_rtd_compensation(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Link or unlink the enrolled EZO RTD temperature probe to EZO pH/EC/DO probes."""
        enabled = bool(payload.get("enabled", True))
        with self._mutation_lock:
            state = self.store.load_state()
            hw = state.get("hardware", {})
            bus = int(hw.get("i2c_bus", 1))
            assignments = hw.get("device_assignments", [])
            rtd = next((a for a in assignments if str(a.get("driver") or "") == "atlas_rtd"), None)
            if enabled and rtd is None:
                raise ValueError("Sistemde kayıtlı EZO RTD su sıcaklığı probu bulunamadı")
            rtd_id = f"i2c_{bus}_{int(rtd['address']):02x}" if (enabled and rtd) else ""
            updated = 0
            for item in assignments:
                if str(item.get("driver") or "") in {"atlas_ph", "atlas_ec", "atlas_do"}:
                    if rtd_id:
                        item["temperature_source_id"] = rtd_id
                    else:
                        item.pop("temperature_source_id", None)
                    updated += 1
            self.store.save_state(state)
            return {"enabled": bool(rtd_id), "rtd_device_id": rtd_id, "updated_probes": updated}

    def discover_i2c(self, _payload: dict[str, Any]) -> dict[str, Any]:
        """Discover the Raspberry Pi bus without changing any device output."""
        initial = self.store.load_state()
        hardware = initial.get("hardware", {})
        bus_number = int(hardware.get("i2c_bus", 1))
        result = I2CHardwareGateway(bus_number).scan(
            hardware.get("device_assignments", [])
        )
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("i2c_registry", {})
            registry.update({
                "schema_version": 1,
                "health": deepcopy(result["health"]),
                "candidates": deepcopy(result["candidates"]),
                "last_scan": deepcopy(result["last_scan"]),
            })
            registry.setdefault("retired_assignments", [])
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
            return deepcopy(saved["i2c_registry"])

    def enroll_i2c_device(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Approve one physically discovered I2C device; addresses are never typed."""
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("i2c_registry", {})
            candidates = registry.setdefault("candidates", {})
            candidate_id = str(payload.get("candidate_id") or "")
            candidate = candidates.get(candidate_id)
            if not isinstance(candidate, dict):
                raise ValueError("Seçilen kablolu cihaz son taramada bulunamadı")
            if not candidate.get("online") or not candidate.get("supported"):
                raise ValueError("Cihaz çevrimiçi ve destekleniyor olmadan eklenemez")

            suggested = str(candidate.get("suggested_driver") or "")
            driver = str(payload.get("driver") or suggested)
            if candidate.get("driver_locked"):
                driver = suggested
            if driver not in _HARDWARE_DRIVERS:
                raise ValueError("Bu kart için geçerli bir sürücü seçin")
            if candidate.get("requires_driver_confirmation") and driver not in {
                "waveshare_motor_hat", "pca9685_generic",
            }:
                raise ValueError("PCA9685 kart tipini doğrulayın")

            hardware = deepcopy(state.get("hardware", {}))
            assignments = hardware.setdefault("device_assignments", [])
            address = int(candidate["address"])
            existing = next(
                (item for item in assignments if int(item.get("address", -1)) == address),
                None,
            )
            retired_match = next((
                item for item in reversed(registry.setdefault("retired_assignments", []))
                if int(item.get("address", -1)) == address
                and item.get("driver") == driver
            ), None)
            assignment = deepcopy(existing or retired_match or {})
            assignment.pop("removed_at", None)
            assignment.update({
                "address": address,
                "driver": driver,
                "name": _text(
                    payload.get("name"), 64,
                    str(candidate.get("model") or f"I²C 0x{address:02X}"),
                ),
            })
            if driver == "waveshare_motor_hat" and not assignment.get("channels"):
                assignment["channels"] = [
                    {"id": channel, "name": f"Motor {channel}", "fluid_id": "unassigned", "pump": {}, "calibration": None}
                    for channel in ("A", "B")
                ]
            if driver != "waveshare_motor_hat":
                assignment.pop("channels", None)
            if existing is None:
                assignments.append(assignment)
            else:
                assignments[assignments.index(existing)] = assignment

            fluid_ids = {
                str(item_id)
                for item_id in state.get("nutrient_inventory", {}).get("records", {})
            }
            hardware["device_assignments"] = self._normalize_assignments(
                assignments, fluid_ids
            )
            state["hardware"] = hardware
            candidate.update({
                "configured": True,
                "enrolled": True,
                "driver": driver,
                "name": assignment["name"],
                "status": "online",
            })
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
            return deepcopy(next(
                item for item in saved["hardware"]["device_assignments"]
                if item["address"] == address
            ))

    def remove_i2c_device(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Detach one configuration while keeping its audit snapshot and fluids."""
        with self._mutation_lock:
            state = self.store.load_state()
            hardware = deepcopy(state.get("hardware", {}))
            assignments = hardware.get("device_assignments", [])
            try:
                address = int(payload.get("address"))
            except (TypeError, ValueError) as error:
                raise ValueError("Kaldırılacak cihaz adresi geçersiz") from error
            removed = next(
                (item for item in assignments if int(item.get("address", -1)) == address),
                None,
            )
            if removed is None:
                raise ValueError("Kaldırılacak kablolu cihaz bulunamadı")
            hardware["device_assignments"] = [
                item for item in assignments if int(item.get("address", -1)) != address
            ]
            state["hardware"] = hardware
            registry = state.setdefault("i2c_registry", {})
            retired = registry.setdefault("retired_assignments", [])
            retired.append({**deepcopy(removed), "removed_at": utc_now()})
            registry["retired_assignments"] = retired[-64:]
            candidate_id = f"i2c_{int(hardware.get('i2c_bus', 1))}_{address:02x}"
            state.setdefault("probe_setups", {}).pop(candidate_id, None)
            candidate = registry.setdefault("candidates", {}).get(candidate_id)
            if isinstance(candidate, dict):
                candidate.update({
                    "configured": False,
                    "enrolled": False,
                    "driver": "",
                    "name": str(candidate.get("model") or ""),
                    "status": "detected" if candidate.get("online") else "offline",
                })
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
            return {
                "removed": deepcopy(removed),
                "hardware": deepcopy(saved["hardware"]),
            }

    @staticmethod
    def _pump_channel(
        state: dict[str, Any], address: int, channel_id: str
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        for assignment in state.get("hardware", {}).get("device_assignments", []):
            if int(assignment.get("address", -1)) != address:
                continue
            if assignment.get("driver") != "waveshare_motor_hat":
                raise ValueError("Seçilen cihaz bir Waveshare motor kartı değil")
            for channel in assignment.get("channels", []):
                if str(channel.get("id") or "").upper() == channel_id:
                    return assignment, channel
            break
        raise ValueError("Seçilen pompa kanalı yapılandırılmamış")

    @staticmethod
    def _confirmed(payload: dict[str, Any]) -> None:
        if payload.get("confirm") is not True and payload.get("confirmed") is not True:
            raise ValueError("Fiziksel güvenlik onayı gerekli")

    def test_pump(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Run a manually confirmed 1-3 second pump test and always stop."""
        self._confirmed(payload)
        try:
            address = int(payload.get("address"))
        except (TypeError, ValueError) as error:
            raise ValueError("Motor kartı adresi geçersiz") from error
        channel_id = str(payload.get("channel") or "").upper()
        seconds = float(_required_number(
            payload.get("seconds"), field="Test süresi", low=1, high=3
        ))
        speed = int(_required_number(
            payload.get("speed"), field="Pompa hızı", low=20, high=100,
            integer=True,
        ))
        suction_hose_cm = _bounded_number(
            payload.get("suction_hose_cm"), 20, 0, 1000
        )
        discharge_hose_cm = _bounded_number(
            payload.get("discharge_hose_cm"), 60, 0, 1000
        )
        state = self.store.load_state()
        _, ch_meta = self._pump_channel(state, address, channel_id)
        bus_number = int(state.get("hardware", {}).get("i2c_bus", 1))
        with self._hardware_lock:
            I2CHardwareGateway(bus_number).run_pump(
                address, channel_id, seconds, speed
            )
        cal = ch_meta.get("calibration") if isinstance(ch_meta.get("calibration"), dict) else {}
        flow = cal.get("flow_ml_s")
        if isinstance(flow, (int, float)) and flow > 0:
            from .automation import record_pump_dispense_in_state
            from .targets import _area_timezone
            with self._mutation_lock:
                st = self.store.load_state()
                today_iso = datetime.now(_area_timezone(st)).date().isoformat()
                record_pump_dispense_in_state(st, address, channel_id, round(seconds * float(flow), 3), today_iso)
                self.store.save_state(st)
        return {
            "address": address,
            "channel": channel_id,
            "seconds": seconds,
            "speed": speed,
            "stopped": True,
        }

    def start_pump_calibration(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Run one measured calibration interval and issue a short-lived receipt."""
        self._confirmed(payload)
        try:
            address = int(payload.get("address"))
        except (TypeError, ValueError) as error:
            raise ValueError("Motor kartı adresi geçersiz") from error
        channel_id = str(payload.get("channel") or "").upper()
        seconds = float(_required_number(
            payload.get("seconds"), field="Kalibrasyon süresi", low=2, high=30
        ))
        speed = int(_required_number(
            payload.get("speed"), field="Pompa hızı", low=20, high=100,
            integer=True,
        ))
        suction_hose_cm = _bounded_number(
            payload.get("suction_hose_cm"), 20, 0, 1000
        )
        discharge_hose_cm = _bounded_number(
            payload.get("discharge_hose_cm"), 60, 0, 1000
        )
        state = self.store.load_state()
        self._pump_channel(state, address, channel_id)
        bus_number = int(state.get("hardware", {}).get("i2c_bus", 1))
        with self._hardware_lock:
            I2CHardwareGateway(bus_number).run_pump(
                address, channel_id, seconds, speed
            )
        token = secrets.token_urlsafe(24)
        with self._mutation_lock:
            self._calibration_runs[token] = {
                "address": address,
                "channel": channel_id,
                "seconds": seconds,
                "speed": speed,
                "suction_hose_cm": suction_hose_cm,
                "discharge_hose_cm": discharge_hose_cm,
                "expires_at": time.monotonic() + 600,
            }
        return {
            "token": token,
            "address": address,
            "channel": channel_id,
            "seconds": seconds,
            "speed": speed,
            "stopped": True,
        }

    def complete_pump_calibration(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Persist measured ml/s only for a just-completed physical run."""
        token = str(payload.get("token") or "")
        volume = float(_required_number(
            payload.get("volume_ml"), field="Ölçülen hacim", low=0.01, high=500
        ))
        with self._mutation_lock:
            run = self._calibration_runs.pop(token, None)
            if not run or float(run["expires_at"]) < time.monotonic():
                raise ValueError("Kalibrasyon ölçümü bulunamadı veya süresi doldu")
            state = self.store.load_state()
            _, channel = self._pump_channel(
                state, int(run["address"]), str(run["channel"])
            )
            calibration = {
                "seconds": float(run["seconds"]),
                "volume_ml": round(volume, 3),
                "speed": int(run["speed"]),
                "flow_ml_s": round(volume / float(run["seconds"]), 5),
                "suction_hose_cm": round(float(run["suction_hose_cm"]), 1),
                "discharge_hose_cm": round(float(run["discharge_hose_cm"]), 1),
                "calibrated_at": utc_now(),
            }
            channel["calibration"] = calibration
            channel["calibration_status"] = "measured"
            channel.setdefault("pump", {})["verified"] = True
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
        _, saved_channel = self._pump_channel(
            saved, int(run["address"]), str(run["channel"])
        )
        return deepcopy(saved_channel)

    def discover_network(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Discover read-only LAN candidates and persist the scan inventory."""
        timeout = _bounded_number(payload.get("timeout"), 3, 1, 8)
        mode = payload.get("mode", "iot")
        if mode not in {"iot", "inventory"}:
            raise ValueError("Tarama kapsamı iot veya inventory olmalı")
        discovery = NetworkDiscovery(timeout=float(timeout))
        result = discovery.scan() if mode == "iot" else discovery.scan(mode=mode)
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("device_registry", {})
            registry["schema_version"] = 3
            devices = registry.setdefault("devices", {})
            candidates = registry.setdefault("candidates", {})
            local_ip = str(result.get("local_ip") or "")
            net_cidr = str(result.get("network") or "")
            if local_ip and not local_ip.startswith("127.") and net_cidr:
                import ipaddress
                active_net = ipaddress.ip_network(net_cidr, strict=False)
                for cid, existing_cand in list(candidates.items()):
                    try:
                        if ipaddress.ip_address(str(existing_cand.get("host") or "")) not in active_net:
                            candidates.pop(cid, None)
                    except ValueError:
                        candidates.pop(cid, None)
            overrides = registry.setdefault("identity_overrides", {})
            seen_ids = set()
            for candidate in result["candidates"]:
                candidate = deepcopy(candidate)
                override = overrides.get(_network_identity_anchor(candidate))
                if isinstance(override, dict):
                    for key in ("vendor", "model", "name", "category"):
                        if override.get(key):
                            candidate[key] = deepcopy(override[key])
                    candidate["identity_source"] = "user_confirmed"
                    candidate["identity_confidence"] = 100
                    candidate["evidence"] = list(dict.fromkeys([
                        *(candidate.get("evidence") or []), "Kullanıcı tarafından doğrulandı"
                    ]))[:24]
                candidate_id = str(candidate["id"])
                matched_device_id = next(
                    (device_id for device_id, item in devices.items() if _same_network_device(item, candidate)),
                    None,
                )
                if matched_device_id is not None:
                    candidate_id = matched_device_id
                    candidate["id"] = candidate_id
                    seen_ids.add(candidate_id)
                    enrolled = devices[candidate_id]
                    for key in (
                        "host", "port", "ports", "mac", "model", "firmware",
                        "generation", "capabilities", "supported", "requires_auth",
                        "source", "last_seen", "hostname", "manufacturer", "protocol",
                        "discovery_methods", "identity_confidence", "identity_source",
                        "evidence", "category", "adapter_available", "mac_local", "oui_manufacturer",
                    ):
                        if key in candidate:
                            if enrolled.get("connection_id") and key in {"capabilities", "adapter_available"}:
                                continue
                            enrolled[key] = deepcopy(candidate[key])
                    enrolled["online"] = True
                    enrolled["connection_status"] = (
                        "awaiting_telemetry" if enrolled.get("connection_id") else
                        "credentials_required"
                        if enrolled.get("requires_auth")
                        else "adapter_pending"
                    )
                    for stale_id, stale in list(candidates.items()):
                        if _same_network_device(stale, candidate):
                            candidates.pop(stale_id, None)
                    continue
                matched_candidate_id = next(
                    (item_id for item_id, item in candidates.items() if _same_network_device(item, candidate)),
                    None,
                )
                if matched_candidate_id and matched_candidate_id != candidate_id:
                    candidates.pop(matched_candidate_id, None)
                seen_ids.add(candidate_id)
                candidates[candidate_id] = {**deepcopy(candidate), "online": True}
            for candidate_id, candidate in candidates.items():
                _normalize_network_record(candidate)
                if candidate_id not in seen_ids:
                    candidate["online"] = False
                    candidate["discovery_status"] = "not_seen_this_scan"
            for device_id, device in devices.items():
                _normalize_network_record(device)
                if device_id not in seen_ids:
                    device["online"] = False
            for candidate_id, candidate in list(candidates.items()):
                compact_mac = "".join(character for character in str(candidate.get("mac") or "") if character.isalnum()).upper()
                if compact_mac in {"000000000000", "FFFFFFFFFFFF"}:
                    candidates.pop(candidate_id, None)
            registry["last_scan"] = {
                key: deepcopy(value) for key, value in result.items() if key != "candidates"
            }
            saved = self.store.save_state(state)
            saved_registry = saved["device_registry"]
            return {
                "last_scan": deepcopy(saved_registry["last_scan"]),
                "candidates": deepcopy(saved_registry.get("candidates", {})),
                "devices": deepcopy(saved_registry.get("devices", {})),
            }

    def enroll_network_device(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Move one discovered candidate into the approved device inventory."""
        allowed_roles = {
            "unassigned", "environment_sensor", "co2_sensor", "light_dimmer",
            "light_power", "outlet_bank", "humidifier", "sensor", "switch", "camera",
        }
        allowed_vendors = {"Shelly", "Tuya", "TP-Link / Tapo", "Dreo", "Matter", "ONVIF", "Camera", "Diğer"}
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("device_registry", {})
            candidates = registry.setdefault("candidates", {})
            devices = registry.setdefault("devices", {})
            candidate_id = str(payload.get("candidate_id") or "")
            candidate = candidates.get(candidate_id) or devices.get(candidate_id)
            if not isinstance(candidate, dict):
                raise ValueError("Seçilen ağ cihazı adayı bulunamadı")
            manual_confirmation = bool(payload.get("confirm_identity"))
            requested_vendor = _text(payload.get("vendor"), 64, str(candidate.get("vendor") or "Unknown"))
            requested_model = _text(payload.get("model"), 96, str(candidate.get("model") or ""))
            if not candidate.get("supported") and not manual_confirmation:
                raise ValueError("Cihazın marka/model kimliğini doğrulayın")
            if manual_confirmation and requested_vendor not in allowed_vendors:
                raise ValueError("Seçilen cihaz üreticisi desteklenmiyor")
            role = str(payload.get("role") or candidate.get("suggested_role") or "unassigned")
            if role not in allowed_roles:
                raise ValueError("Bu cihaz rolü desteklenmiyor")
            device = deepcopy(candidate)
            if manual_confirmation:
                device.update({
                    "vendor": requested_vendor,
                    "model": requested_model,
                    "identity_source": "user_confirmed",
                    "identity_confidence": 100,
                    "supported": bool(candidate.get("supported")) if requested_vendor == candidate.get("vendor") and requested_model == candidate.get("model") else False,
                    "category": "grow_iot" if requested_vendor != "Diğer" else "other",
                })
                evidence = list(dict.fromkeys([
                    *(device.get("evidence") or []), "Kullanıcı tarafından doğrulandı"
                ]))[:24]
                device["evidence"] = evidence
            device.update({
                "name": _text(payload.get("name"), 96, str(candidate.get("name") or "Ağ cihazı")),
                "role": role,
                "status": "enrolled",
                "verified": False,
                "connection_status": (
                    "credentials_required"
                    if candidate.get("requires_auth")
                    else "adapter_pending"
                ),
                "enrolled_at": str(candidate.get("enrolled_at") or utc_now()),
            })
            devices[candidate_id] = device
            candidates.pop(candidate_id, None)
            registry["schema_version"] = 3
            registry.setdefault("assignments", {})[candidate_id] = {"role": role}
            if manual_confirmation:
                registry.setdefault("identity_overrides", {})[_network_identity_anchor(device)] = {
                    "vendor": device["vendor"],
                    "model": device["model"],
                    "name": device["name"],
                    "category": device["category"],
                    "confirmed_at": utc_now(),
                }
            saved = self.store.save_state(state)
            return deepcopy(saved["device_registry"]["devices"][candidate_id])

    def remove_network_device(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Remove an approved role but retain a visible discovery candidate."""
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("device_registry", {})
            devices = registry.setdefault("devices", {})
            candidates = registry.setdefault("candidates", {})
            candidate_id = str(payload.get("candidate_id") or "")
            device = devices.pop(candidate_id, None)
            if not isinstance(device, dict):
                raise ValueError("Kaldırılacak ağ cihazı bulunamadı")
            candidate = deepcopy(device)
            for key in ("role", "enrolled_at", "verified", "connection_status"):
                candidate.pop(key, None)
            candidate["status"] = "candidate"
            candidates[candidate_id] = candidate
            registry.setdefault("assignments", {}).pop(candidate_id, None)
            retired = registry.setdefault("retired_devices", [])
            retired.append({**deepcopy(device), "removed_at": utc_now()})
            registry["retired_devices"] = retired[-64:]
            state["engine_enabled"] = False
            saved = self.store.save_state(state)
            return deepcopy(saved["device_registry"])
