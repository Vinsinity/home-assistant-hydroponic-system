"""Interpret documented Atlas responses without inferring a physical connection.

A successful I²C response proves a responsive circuit, not a connected probe.
Fault codes and range limits below are defined by the linked model datasheets.
"""
from __future__ import annotations

SOURCES = {
    "PH": "https://files.atlas-scientific.com/pH_EZO_Datasheet.pdf",
    "RTD": "https://files.atlas-scientific.com/EZO_RTD_Datasheet.pdf",
}
FAULTS = {"RTD": {-1023.0: ("probe_absent", "Kart prob yok hata kodu bildirdi (-1023)")}}


def interpret(model: str, raw_value: float, metadata: dict) -> tuple[str, str]:
    metadata.update(transport_state="responding", probe_state="unknown", raw_value=raw_value)
    if model in SOURCES:
        metadata["diagnostic_source"] = SOURCES[model]
    fault = FAULTS.get(model, {}).get(raw_value)
    if fault:
        metadata.update(probe_state="absent", diagnostic_code=fault[0])
        return "invalid", fault[1]
    if model == "PH":
        setting = str(metadata.get("extended_scale", "")).strip().lower()
        extended = setting == "?phext,1"
        known = setting in {"?phext,0", "?phext,1"}
        low, high = (-1.6, 15.6) if extended else (0.0, 14.0)
        metadata["measurement_range"] = {"minimum": low, "maximum": high, "verified": known}
        if raw_value <= low or raw_value >= high:
            metadata["diagnostic_code"] = "range_boundary"
            return "suspect", "pH ölçek sınırında; prob bağlantısını ve elektriksel gürültüyü kontrol edin. Bağlantı durumu bu okumadan belirlenemez."
    return "valid", ""
