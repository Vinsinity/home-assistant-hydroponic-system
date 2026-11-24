"""Daily care records. All projections can be rebuilt from immutable events.

No measurements in this module claim to be live sensor readings, and no care
record sends commands to physical equipment. Called under the service lock.
"""
from copy import deepcopy
from datetime import date, datetime, timedelta
import hashlib
import json
import math
from uuid import uuid4
from zoneinfo import ZoneInfo

from custom_components.hydroponic_system.journal import normalize_user_event_values
from .tracking import _tracking, _when, _text, _identifier, _placement_at
from .areas import canonical_area, canonical_environment

# Instrument bounds, not crop targets. Values outside a crop target remain valid
# observations; growers can record a problem without the form rejecting it.
METRICS = {
    "ph": ("pH", "pH", 0, 14), "ec": ("EC", "mS/cm", 0, 100),
    "water_temperature": ("Su sıcaklığı", "°C", -20, 100),
    "air_temperature": ("Hava sıcaklığı", "°C", -50, 100),
    "humidity": ("Bağıl nem", "%", 0, 100),
    "water_volume": ("Ölçülen su hacmi", "L", 0, 100000),
    "height": ("Bitki boyu", "cm", 0, 10000),
    "dissolved_oxygen": ("Çözünmüş oksijen", "mg/L", 0, 100),
    "ppfd": ("PPFD", "µmol/m²/s", 0, 10000),
}
VOIDABLE = {"manual_measurement", "plant_observation", "user_note", "water_added", "water_changed",
            "nutrient_dose", "ph_dose", "reservoir_volume", "maintenance", "calibration"}


def numeric(value, label, low=0, high=100000):
    try:
        result = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{label} için sayı girin") from None
    if isinstance(value, bool) or not math.isfinite(result) or not low <= result <= high:
        raise ValueError(f"{label}: {low}–{high} arasında olmalı")
    return result


def effective_events(state):
    voided = {e.get("data", {}).get("target_event_id") for e in state.get("events", []) if e["type"] == "journal_voided"}
    return [e for e in state.get("events", []) if e["id"] not in voided]


def task_projection(state):
    tasks = {}
    for event in state.get("events", []):
        data = event.get("data", {})
        if event["type"] == "care_task_created":
            tasks[data["task_id"]] = {**deepcopy(data), "cultivation_id": event.get("cultivation_id") or "",
                                      "status": "open", "created_at": event["created_at"]}
        elif event["type"] in {"care_task_completed", "care_task_cancelled"} and data.get("task_id") in tasks:
            tasks[data["task_id"]].update(status="done" if event["type"] == "care_task_completed" else "cancelled",
                                         completed_at=event["occurred_at"])
    for task in tasks.values():
        task['area_id'] = canonical_area(state.get('tracking', {}), task.get('area_id', ''))
    return list(tasks.values())


def scope_for(state, payload):
    """Resolve occurrence-time plant membership and explicit area context."""
    tracking = _tracking(state)
    records = state.get("cultivations", {}).get("records", {})
    plant_id = _identifier(payload.get("plant_id"), "Bitki", optional=True)
    plant = tracking["plants"].get(plant_id)
    if plant_id and not plant:
        raise ValueError("Bitki bulunamadı")
    cultivation_id = str(payload.get("cultivation_id") or "")
    grow = records.get(cultivation_id, {})
    if cultivation_id and not grow:
        raise ValueError("Yetiştirme bulunamadı")
    environment_id = canonical_environment(tracking, str(payload.get("environment_id") or payload.get("circuit_id") or ""))
    area_id = canonical_area(tracking, str(payload.get("area_id") or ""))
    if not plant_id and not environment_id:
        environment_id = grow.get("environment_id", "")
        if not environment_id and "environment_id" not in payload and "circuit_id" not in payload:
            environment_id = tracking.get("selected_environment_id", "")
    environment = tracking["circuits"].get(environment_id, {})
    zone = environment.get("timezone") or tracking["areas"].get(area_id, {}).get("timezone") or (plant or {}).get("timezone") or "Europe/Istanbul"
    when = _when(payload, zone)
    if plant:
        if when["occurred_at"] < plant["registered_at"]:
            raise ValueError("Kayıt bitkinin kayıt zamanından önce olamaz")
        placement = _placement_at(tracking, plant_id, when["occurred_at"])
        actual_environment = (placement or {}).get("circuit_id", "")
        if environment_id and environment_id != actual_environment:
            raise ValueError("Kayıt ortamı bitkinin o tarihteki konumuyla uyuşmuyor")
        environment_id = actual_environment
        environment = tracking["circuits"].get(environment_id, {})
        membership = next((m for m in reversed(tracking["memberships"]) if m["plant_id"] == plant_id
                           and m["started_at"] <= when["occurred_at"]
                           and (not m.get("ended_at") or when["occurred_at"] < m["ended_at"])), {})
        actual_cycle = membership.get("cultivation_id", "")
        if cultivation_id and cultivation_id != actual_cycle:
            raise ValueError("Bitki bu tarihte seçilen döngüde değildi")
        cultivation_id = actual_cycle
        grow = records.get(cultivation_id, {})
    if environment_id and not environment:
        raise ValueError("Ortam bulunamadı")
    actual_area = environment.get("area_id") or grow.get("area_id") or ""
    if area_id and actual_area and area_id != actual_area:
        raise ValueError("Kayıt alanı, ortamı ve döngüsü uyuşmuyor")
    if grow.get("area_id") and environment.get("area_id") and grow["area_id"] != environment["area_id"]:
        raise ValueError("Döngü ve ortam farklı alanlara ait")
    area_id = actual_area or area_id
    if not area_id and not plant_id and not cultivation_id and "area_id" not in payload:
        area_id = tracking.get("selected_area_id", "")
    if area_id and area_id not in tracking["areas"]:
        raise ValueError("Alan bulunamadı")
    zone = environment.get("timezone") or tracking["areas"].get(area_id, {}).get("timezone") or zone
    when = _when(payload, zone)
    if grow and when["local_date"] < grow["start_date"]:
        raise ValueError("Kayıt döngü başlangıcından önce olamaz")
    if grow.get("completed_at") and when["local_date"] > datetime.fromisoformat(grow["completed_at"].replace("Z", "+00:00")).astimezone(ZoneInfo(zone)).date().isoformat():
        raise ValueError("Kayıt döngü bitişinden sonra olamaz; gerçekleştiği günü seçin")
    return {"area_id": area_id, "environment_id": environment_id, "circuit_id": environment_id,
            "plant_id": plant_id, "cultivation_id": cultivation_id}, when


class JournalWorkflows:
    def __init__(self, store, tracking):
        self.store, self.tracking = store, tracking

    def apply(self, operation, payload, *, _state=None):
        if operation not in {"entry", "task", "complete_task", "cancel_task", "void", "harvest", "correct_harvest"}:
            raise ValueError("Günlük işlemi bulunamadı")
        state = _state if _state is not None else self.store.load_state()
        request_id = _identifier(payload.get("request_id") or uuid4().hex, "İşlem kimliği")
        digest = hashlib.sha256(json.dumps([operation, payload], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        existing = next((e for e in state.get("events", []) if e.get("data", {}).get("request_id") == request_id), None)
        if existing:
            if existing["data"].get("request_hash") != digest:
                raise ValueError("Bu işlem kimliği daha önce farklı bir kayıt için kullanıldı")
            return deepcopy(existing)
        self.request = {"request_id": request_id, "request_hash": digest}
        event = getattr(self, operation)(state, payload)
        if _state is None:
            self.store.save_state(state)
        return deepcopy(event)

    def emit(self, state, kind, scope, when, note, data):
        return self.tracking._event(state, kind, scope.get("cultivation_id"), when, note,
                                    {**scope, **data, **self.request})

    def entry(self, state, payload):
        scope, when = scope_for(state, payload)
        kind = str(payload.get("type") or "user_note")
        note = _text(payload.get("note"), "Not", 4000)
        values = payload.get("values", {})
        if not isinstance(values, dict):
            raise ValueError("Kayıt değerleri geçersiz")
        if kind == "manual_measurement":
            readings = values.get("measurements", {})
            if not isinstance(readings, dict) or not readings or set(readings) - METRICS.keys():
                raise ValueError("En az bir bilinen ölçüm girin")
            data = {"measurements": {key: {"value": numeric(value, *[METRICS[key][i] for i in (0, 2, 3)]),
                    "unit": METRICS[key][1]} for key, value in readings.items()}, "measurement_source": "manual"}
            note = note or "Elle ölçüm kaydedildi"
        elif kind == "plant_observation":
            if not scope["plant_id"]:
                raise ValueError("Gözlem için bitki seçin")
            health = values.get("health", "unassessed")
            if health not in {"unassessed", "healthy", "watch", "problem"}:
                raise ValueError("Gözlem durumu geçersiz")
            data = {"health": health}
            if not note:
                raise ValueError("Ne gözlemlediğinizi yazın")
        else:
            if "amount" in values:
                numeric(values["amount"], "Miktar")
            data = normalize_user_event_values(kind, values)
            if not note and kind in {"water_added", "water_changed", "reservoir_volume", "nutrient_dose", "ph_dose"}:
                note = {"water_added": "Su eklendi", "water_changed": "Su değiştirildi",
                        "reservoir_volume": "Su hacmi ölçüldü", "nutrient_dose": "Besin uygulandı",
                        "ph_dose": "pH düzenleyici uygulandı"}[kind]
            if not note:
                raise ValueError("Günlük notu boş olamaz")
            if kind in {"nutrient_dose", "ph_dose"}:
                data["product_name"] = _text(values.get("product_name"), "Ürün adı", 160, required=True)
                if values.get("solution_volume_l") not in (None, ""):
                    data["solution_volume_l"] = numeric(values["solution_volume_l"], "Uygulanan karışım hacmi", .001)
            if kind == "water_changed":
                data["removed_l"] = numeric(values.get("removed_l", data["amount"]), "Boşaltılan su")
        if kind in {"water_added", "water_changed", "reservoir_volume", "nutrient_dose", "ph_dose"} and not scope["environment_id"]:
            raise ValueError("Su ve besin kaydı için ortam seçin")
        return self.emit(state, kind, scope, when, note, data)

    def task(self, state, payload):
        scope, when = scope_for(state, {**payload, "local_date": None, "occurred_at": None})
        title = _text(payload.get("title"), "Yapılacak iş", 160, required=True)
        try:
            due = date.fromisoformat(str(payload.get("due_date"))).isoformat()
        except ValueError:
            raise ValueError("Bakım günü seçin") from None
        repeat = numeric(payload.get("repeat_days", 0), "Tekrar aralığı", 0, 365)
        if repeat != int(repeat):
            raise ValueError("Tekrar aralığı tam gün olmalı")
        return self.emit(state, "care_task_created", scope, when, title,
                         {"task_id": uuid4().hex, "title": title, "due_date": due, "repeat_days": int(repeat)})

    def _close_task(self, state, payload, completed):
        task = next((t for t in task_projection(state) if t["task_id"] == payload.get("task_id")), None)
        if not task or task["status"] != "open":
            raise ValueError("Bu bakım işi açık değil; listeyi yenileyin")
        scope = {k: task.get(k, "") for k in ("area_id", "environment_id", "circuit_id", "plant_id", "cultivation_id")}
        zone = _tracking(state)["areas"].get(scope["area_id"], {}).get("timezone", "Europe/Istanbul")
        when = _when(payload, zone)
        if when["occurred_at"] < task["created_at"]:
            raise ValueError("Tamamlama, işin oluşturulmasından önce olamaz")
        note = _text(payload.get("note"), "Not", 4000)
        event = self.emit(state, "care_task_completed" if completed else "care_task_cancelled", scope, when,
                          task["title"] + (": " + note if note else ""), {"task_id": task["task_id"]})
        if completed and task["repeat_days"]:
            due = (date.fromisoformat(max(task["due_date"], when["local_date"])) + timedelta(days=task["repeat_days"])).isoformat()
            # The follow-up is one new task, not missed occurrences accumulated in a loop.
            self.tracking._event(state, "care_task_created", scope["cultivation_id"], when, task["title"],
                {**scope, "task_id": uuid4().hex, "title": task["title"], "due_date": due,
                 "repeat_days": task["repeat_days"], "previous_task_id": task["task_id"]})
        return event

    def complete_task(self, state, payload):
        return self._close_task(state, payload, True)

    def cancel_task(self, state, payload):
        return self._close_task(state, payload, False)

    def close_related_tasks(self, state, when, *, plant_id="", cultivation_id=""):
        when = _when({}, when["timezone"])
        for task in task_projection(state):
            if task["status"] != "open" or not ((plant_id and task.get("plant_id") == plant_id)
                    or (cultivation_id and task.get("cultivation_id") == cultivation_id)):
                continue
            scope = {k: task.get(k, "") for k in ("area_id", "environment_id", "circuit_id", "plant_id", "cultivation_id")}
            self.tracking._event(state, "care_task_cancelled", scope["cultivation_id"], when,
                task["title"] + " · Bitki veya döngü tamamlandığı için kapatıldı", {**scope, "task_id": task["task_id"]})

    def void(self, state, payload):
        target = next((e for e in effective_events(state) if e["id"] == payload.get("target_event_id")), None)
        group = (target or {}).get("data", {}).get("entry_group_id")
        if not target or (target["type"] not in VOIDABLE and not (group and target["type"] == "media_attachment")) or target.get("source") == "hardware":
            raise ValueError("Bu kayıt iptal edilemez veya zaten iptal edildi")
        note = _text(payload.get("note"), "İptal nedeni", 4000, required=True)
        scope = {k: target.get("data", {}).get(k, "") for k in ("area_id", "environment_id", "circuit_id", "plant_id")}
        scope["cultivation_id"] = target.get("cultivation_id") or ""
        targets = [e for e in effective_events(state) if group and e.get("data", {}).get("entry_group_id") == group] if group else [target]
        when = _when({}, target.get("data", {}).get("timezone", "Europe/Istanbul"))
        results = [self.emit(state, "journal_voided", scope, when, note, {"target_event_id": e["id"]}) for e in targets]
        return results[0]

    def harvest(self, state, payload):
        scope, when = scope_for(state, payload)
        tracking = _tracking(state)
        plant = tracking["plants"].get(scope["plant_id"])
        if not plant or plant["status"] != "active":
            raise ValueError("Aktif bir bitki seçin")
        outcome = payload.get("outcome", "partial")
        if outcome not in {"partial", "harvested", "lost", "removed"}:
            raise ValueError("Bitki sonucu geçersiz")
        data = {"outcome": outcome}
        if outcome in {"partial", "harvested"}:
            data["amount"] = numeric(payload.get("amount"), "Hasat miktarı", .001, 1000000)
            if payload.get("unit") not in {"g", "kg", "adet"}:
                raise ValueError("Hasat birimi g, kg veya adet olmalı")
            data["unit"] = payload["unit"]
            data["harvest_form"] = _text(payload.get("harvest_form"), "Ürün / tartım biçimi", 120, required=True)
        note = _text(payload.get("note"), "Not", 4000)
        if outcome in {"lost", "removed"} and not note:
            raise ValueError("Kayıp veya çıkarma nedenini yazın")
        event = self.emit(state, "plant_harvest" if outcome in {"partial", "harvested"} else "plant_outcome", scope, when, note or plant["label"], data)
        if outcome != "partial":
            self.tracking._place(tracking, plant, "", "", when, event["id"])
            for membership in tracking["memberships"]:
                if membership["plant_id"] == plant["id"] and not membership.get("ended_at"):
                    if membership["started_at"] > when["occurred_at"]:
                        raise ValueError("Sonuç, döngüye katılıştan önce olamaz")
                    membership["ended_at"] = when["occurred_at"]
            plant.update(status="archived", outcome=outcome, archived_at=when["occurred_at"],
                         harvested_at=when["occurred_at"] if outcome == "harvested" else None,
                         cultivation_id="", updated_at=when["created_at"])
            self.close_related_tasks(state, when, plant_id=plant["id"])
        return event

    def correct_harvest(self, state, payload):
        target = next((e for e in state.get("events", []) if e["id"] == payload.get("target_event_id") and e["type"] == "plant_harvest"), None)
        if not target:
            raise ValueError("Hasat kaydı bulunamadı")
        amount = numeric(payload.get("amount"), "Düzeltilmiş hasat miktarı", .001, 1000000)
        unit = payload.get("unit")
        if unit not in {"g", "kg", "adet"}:
            raise ValueError("Hasat birimi g, kg veya adet olmalı")
        form = _text(payload.get("harvest_form"), "Ürün / tartım biçimi", 120, required=True)
        note = _text(payload.get("note"), "Düzeltme nedeni", 4000, required=True)
        scope = {k: target["data"].get(k, "") for k in ("area_id", "environment_id", "circuit_id", "plant_id")}
        scope["cultivation_id"] = target.get("cultivation_id") or ""
        return self.emit(state, "harvest_corrected", scope, _when({}, target["data"].get("timezone", "Europe/Istanbul")), note,
                         {"target_event_id": target["id"], "amount": amount, "unit": unit, "harvest_form": form})
