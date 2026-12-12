"""Sensors for INIM Prime partitions, zones and the fault summary."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import InimPrimeConfigEntry
from .const import CONF_NAMES, CONF_ZONE_TYPES, PARTITION_STATES, ZONE_STATES
from .coordinator import InimPrimeCoordinator
from .decode import (
    build_zone_type_map,
    decode_partition,
    decode_zone,
    default_name,
    parse_names,
    partition_mode,
)
from .entity import InimItemEntity, InimPrimeEntity, prune_entities
from .faults import active_problems

ZONE_ICONS = {
    "ready": "mdi:shield-check",
    "not_ready": "mdi:door-open",
    "bypassed": "mdi:shield-off",
    "alarm": "mdi:alarm-light",
    "tamper": "mdi:alarm-light",
    "alarm_memory": "mdi:alarm-light-outline",
    "tamper_memory": "mdi:alarm-light-outline",
    "not_configured": "mdi:help-circle-outline",
}
PARTITION_ICONS = {
    "disarmed": "mdi:shield-off-outline",
    "away": "mdi:shield-lock",
    "stay": "mdi:shield-home",
    "instant": "mdi:shield-flash",
    "alarm": "mdi:alarm-light",
    "not_configured": "mdi:help-circle-outline",
}


async def async_setup_entry(
    hass: HomeAssistant,
    entry: InimPrimeConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Create one sensor per enabled partition / zone (+ fault summary)."""
    coordinator = entry.runtime_data
    names = parse_names(entry.options.get(CONF_NAMES))

    entities: list[SensorEntity] = []
    for n in coordinator.partitions:
        entities.append(InimPartitionSensor(coordinator, entry, n, names.get(f"p{n}")))
    zone_types = build_zone_type_map(entry.options.get(CONF_ZONE_TYPES))
    for n in coordinator.zones:
        entities.append(
            InimZoneSensor(
                coordinator, entry, "z", n, names.get(f"z{n}"), zone_types.get(n)
            )
        )
    for n in coordinator.zones_d:
        entities.append(InimZoneSensor(coordinator, entry, "d", n, names.get(f"d{n}")))
    if coordinator.fault_keys:
        entities.append(InimFaultSummarySensor(coordinator, entry))

    prune_entities(hass, entry, "sensor", (e.unique_id for e in entities))
    async_add_entities(entities)


class InimZoneSensor(InimItemEntity, SensorEntity):
    """State of a zone."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ZONE_STATES
    _attr_translation_key = "zone"

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        key: str,
        number: int,
        custom_name: str | None,
        zone_type: str | None = None,
    ) -> None:
        super().__init__(coordinator, entry, key, number)
        self._zone_type = zone_type
        self._zone_name = custom_name or default_name(key, number)
        self._attr_name = self._zone_name
        self._attr_unique_id = f"{entry.entry_id}_{key}{number}"

    @property
    def native_value(self) -> str | None:
        if self._raw is None:
            return None
        return self.coordinator.zone_states.get(
            (self._key, self._number), decode_zone(self._raw)[0]
        )

    @property
    def icon(self) -> str:
        return ZONE_ICONS.get(self.native_value or "", "mdi:shield")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        raw = self._raw
        attrs: dict[str, Any] = {
            "inim_type": "zone",
            "number": self._number,
            "label": f"{self._number}{'D' if self._key == 'd' else ''}",
            "zone_name": self._zone_name,
            "kind": "d" if self._key == "d" else "main",
        }
        if self._zone_type:
            attrs["zone_type"] = self._zone_type
        if raw is not None:
            attrs.update(decode_zone(raw)[1])
            attrs["raw"] = raw
        return attrs


class InimPartitionSensor(InimItemEntity, SensorEntity):
    """State of a partition (sector)."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = PARTITION_STATES
    _attr_translation_key = "partition"

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        number: int,
        custom_name: str | None,
    ) -> None:
        super().__init__(coordinator, entry, "p", number)
        self._attr_name = custom_name or default_name("p", number)
        self._attr_unique_id = f"{entry.entry_id}_p{number}"

    @property
    def native_value(self) -> str | None:
        raw = self._raw
        return None if raw is None else decode_partition(raw)[0]

    @property
    def icon(self) -> str:
        return PARTITION_ICONS.get(self.native_value or "", "mdi:shield")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        raw = self._raw
        attrs: dict[str, Any] = {"inim_type": "partition", "number": self._number}
        if raw is not None:
            flags = decode_partition(raw)[1]
            attrs.update(flags)
            attrs["mode"] = partition_mode(flags)
            attrs["raw"] = raw
        return attrs


class InimFaultSummarySensor(InimPrimeEntity, SensorEntity):
    """Number of active faults, with the list in the attributes."""

    _attr_name = "Guasti centrale"
    _attr_icon = "mdi:alert-circle-outline"

    def __init__(
        self, coordinator: InimPrimeCoordinator, entry: InimPrimeConfigEntry
    ) -> None:
        super().__init__(coordinator, entry)
        self._attr_unique_id = f"{entry.entry_id}_faults_summary"

    @property
    def _words(self) -> dict[int, int]:
        return (self.coordinator.data or {}).get("f", {})

    @property
    def available(self) -> bool:
        # Stay available (state unknown) while the raw block is known, so the
        # diagnostic attributes remain visible
        data = self.coordinator.data or {}
        return super().available and bool(self._words or data.get("fb"))

    @property
    def native_value(self) -> int | None:
        if not self._words:
            return None
        return len(active_problems(self._words))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        words = self._words
        return {
            "inim_type": "faults",
            "active_faults": active_problems(words),
            "reg_5100": words.get(0),
            "reg_5102": words.get(1),
            "reg_5104": words.get(2),
            "block_5100_5105": [
                f"0x{v:04X}"
                for _, v in sorted(((self.coordinator.data or {}).get("fb") or {}).items())
            ],
            "reg_hex": {
                str(5100 + 2 * i): (f"0x{words[i]:04X}" if i in words else None)
                for i in range(3)
            },
        }
