"""Atlas EZO capabilities backed by model identities, never by I2C address.

Protocol sources are the manufacturer's datasheets linked in each entry. This
catalog describes implemented software operations, not a claim of bench testing.
UART, USB EZO-Complete, OEM and industrial transmitters need other transports.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class AtlasChannel:
    channel_id: str
    name: str
    unit: str | None
    minimum: float | None = None
    maximum: float | None = None


@dataclass(frozen=True)
class AtlasModel:
    model: str
    driver: str
    address: int
    channels: tuple[AtlasChannel, ...]
    outputs: tuple[tuple[str, tuple[str, ...]], ...] = ()
    calibration_operations: tuple[str, ...] = ()
    calibration_query: str | None = None
    processing_time: float = 0.9
    kind: str = "sensor"
    datasheet: str = ""
    notes: str = ""

    def capabilities(self) -> dict[str, Any]:
        result = {
            "identify": True,
            "read": self.kind == "sensor",
            "calibration_status": bool(self.calibration_query),
            "calibrate": list(self.calibration_operations),
            "bounded_dispense": self.kind == "pump",
            "continuous_dispense": False,
            "automatic_dosing": False,
            "transport": "i2c",
        }
        if self.kind == "pump":
            result.update({
                "min_volume_ml": 10 if self.model == "PMPL" else 0.5,
                "max_volume_ml": 10,
                "integer_volume": self.model == "PMPL",
                "min_seconds": 2, "max_seconds": 30,
                "pump_calibration": True,
                "calibration_trial": {
                    "volume_ml": 150 if self.model == "PMPL" else 10,
                    "seconds": 30, "mode": "volume_time", "water_only": True,
                    "requires_primed_tubing": True, "expires_after_seconds": 900,
                },
            })
        return result


def _c(key, name, unit, low=None, high=None):
    return AtlasChannel(key, name, unit, low, high)


def _pdf(name):
    return "https://files.atlas-scientific.com/" + name


# Output order is the documented measurement wire order, not the order returned
# by O,? (notably DO reports its enabled set as %,mg but measures mg,%).
ATLAS_MODELS = {
    "PH": AtlasModel("PH", "atlas_ph", 0x63,
        (_c("ph", "pH", "pH", 0, 14),),
        calibration_operations=("mid", "low", "high", "clear"), calibration_query="Cal,?",
        datasheet=_pdf("pH_EZO_Datasheet.pdf")),
    "EC": AtlasModel("EC", "atlas_ec", 0x64,
        (_c("ec", "İletkenlik", "µS/cm", 0), _c("tds", "TDS", "ppm", 0),
         _c("salinity", "Tuzluluk", "PSU", 0, 42), _c("specific_gravity", "Özgül ağırlık", None, 0)),
        (("EC", ("ec",)), ("TDS", ("tds",)), ("S", ("salinity",)), ("SG", ("specific_gravity",))),
        ("dry", "one", "low", "high", "clear"), "Cal,?", datasheet=_pdf("EC_EZO_Datasheet.pdf"),
        notes="Ölçüm birimi µS/cm. K sabiti ve TDS çarpanı cihazdan sorgulanır."),
    "DO": AtlasModel("DO", "atlas_do", 0x61,
        (_c("dissolved_oxygen", "Çözünmüş oksijen", "mg/L", 0, 100),
         _c("dissolved_oxygen_saturation", "Oksijen doygunluğu", "%", 0, 350)),
        (("MG", ("dissolved_oxygen",)), ("%", ("dissolved_oxygen_saturation",))),
        ("atmospheric", "zero", "clear"), "Cal,?", datasheet=_pdf("DO_EZO_Datasheet.pdf")),
    "RTD": AtlasModel("RTD", "atlas_rtd", 0x66,
        (_c("water_temperature", "Su sıcaklığı", "°C", -126, 1254),),
        calibration_operations=("reference", "clear"), calibration_query="Cal,?", processing_time=0.6,
        datasheet=_pdf("EZO_RTD_Datasheet.pdf"), notes="C/F/K ölçeği sorgulanır; kopuk prob -1023 geçersizdir."),
    "ORP": AtlasModel("ORP", "atlas_orp", 0x62,
        (_c("orp", "Redoks potansiyeli", "mV", -1020, 1020),),
        calibration_operations=("reference", "clear"), calibration_query="Cal,?",
        datasheet=_pdf("ORP_EZO_Datasheet.pdf")),
    "CO2": AtlasModel("CO2", "atlas_co2", 0x69,
        (_c("co2", "Karbondioksit", "ppm", 0, 10000), _c("internal_temperature", "CO₂ iç sıcaklığı", "°C")),
        (("PPM", ("co2",)), ("T", ("internal_temperature",))),
        calibration_query="Cal,?",
        datasheet=_pdf("EZO_CO2_Datasheet.pdf"),
        notes="İç sıcaklık ortam termometresi değildir. Açılıştaki ısınma süresini dikkate alın. Kalibrasyon burada sunulmaz."),
    "O2": AtlasModel("O2", "atlas_o2", 0x6C,
        (_c("oxygen", "Gaz oksijen", "%", 0, 42), _c("oxygen_ppt", "Gaz oksijen (binde)", "ppt", 0, 420)),
        (("%", ("oxygen",)), ("PPT", ("oxygen_ppt",))),
        calibration_query="Cal,?",
        datasheet=_pdf("EZO_O2_datasheet.pdf"), notes="Gaz sensörü; suda çözünmüş oksijen probu değildir. Kalibrasyon burada sunulmaz."),
    "HUM": AtlasModel("HUM", "atlas_hum", 0x6F,
        (_c("humidity", "Bağıl nem", "%", 0, 100), _c("air_temperature", "Hava sıcaklığı", "°C", -20, 80),
         _c("dew_point", "Çiy noktası", "°C")),
        (("HUM", ("humidity",)), ("T", ("air_temperature",)), ("DEW", ("dew_point",))),
        ("temperature", "clear"), "Tcal,?", 0.3, datasheet=_pdf("EZO-HUM-C-Datasheet.pdf")),
    "PRS": AtlasModel("PRS", "atlas_prs", 0x6A,
        (_c("pressure", "Basınç", None),), calibration_query="Cal,?", processing_time=0.9,
        datasheet=_pdf("EZO-PRS-Datasheet.pdf"), notes="Birim U,? ile cihazdan okunur; otomatik sıfırlama yapılmaz."),
    "FLO": AtlasModel("FLO", "atlas_flo", 0x68,
        (_c("total_volume", "Toplam hacim", None, 0), _c("flow_rate", "Akış hızı", None, 0)),
        (("TV", ("total_volume",)), ("FR", ("flow_rate",))), processing_time=0.3,
        datasheet=_pdf("flow_EZO_Datasheet.pdf"),
        notes="Akış metre K tanımı ve hacim birimi kullanıcı tarafından doğrulanmalı. CF ve Frp cihazdan okunur."),
    "RGB": AtlasModel("RGB", "atlas_rgb", 0x70,
        (_c("red", "Kırmızı", None, 0, 255), _c("green", "Yeşil", None, 0, 255), _c("blue", "Mavi", None, 0, 255),
         _c("illuminance", "Aydınlık", "lx", 0, 65535), _c("cie_x", "CIE x", None, 0, 1),
         _c("cie_y", "CIE y", None, 0, 1), _c("cie_Y", "CIE Y", None, 0)),
        (("RGB", ("red", "green", "blue")), ("LUX", ("illuminance",)), ("CIE", ("cie_x", "cie_y", "cie_Y"))),
        processing_time=0.4, datasheet=_pdf("EZO_RGB_Datasheet.pdf"),
        notes="RGB/LUX/CIE açık çıkışları çözümlenir; kamera veya bitki teşhisi değildir. Hedef LED ayarı değiştirilmez."),
    "PMP": AtlasModel("PMP", "atlas_pmp", 0x67, (), kind="pump", calibration_query="Cal,?",
        datasheet=_pdf("EZO_PMP_Datasheet.pdf"), notes="Onaylı 0.5–10 ml, 2–30 saniye. Ayrı su kabında 10 ml/30 sn hacim-zaman kalibrasyonu; sürekli ve açılışta dozaj yok."),
    "PMPL": AtlasModel("PMPL", "atlas_pmp_l", 0x6D, (), kind="pump", calibration_query="Cal,?",
        datasheet=_pdf("EZO_PMP_L_Datasheet.pdf"), notes="Büyük pompa: en az 10 ml ve tam sayı; bu sürümde deneme dozu 10 ml ile sınırlı. Ayrı su kabında 150 ml/30 sn hacim-zaman kalibrasyonu."),
}
ATLAS_DRIVERS = {model.driver: model for model in ATLAS_MODELS.values()}
# Accepted identity spellings, not generic prefix matching.
_IDENTITIES = {**{key: key for key in ATLAS_MODELS}, "FLOW": "FLO", "PMP-L": "PMPL"}


def lookup_model(identity: str) -> AtlasModel | None:
    key = str(identity).strip().upper()
    if key.startswith("EZO-"):
        key = key[4:]
    return ATLAS_MODELS.get(_IDENTITIES.get(key, ""))


def atlas_catalog() -> list[dict[str, Any]]:
    return [{
        "model": model.model, "name": "Atlas EZO " + model.model,
        "driver": model.driver, "default_address": model.address,
        "kind": model.kind, "capabilities": model.capabilities(),
        "channels": [{"channel_id": c.channel_id, "name": c.name, "unit": c.unit} for c in model.channels],
        "datasheet": model.datasheet, "notes": model.notes,
        "validation": "protocol_tests_only",
    } for model in ATLAS_MODELS.values()]
