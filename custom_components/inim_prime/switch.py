"""Zone bypass and output switches for INIM Prime."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import InimPrimeConfigEntry
from .const import CONF_NAMES, SPECIAL_OUTPUTS
from .coordinator import InimPrimeCoordinator
from .decode import (
    decode_output,
    decode_zone,
    default_name,
    output_coil,
    parse_names,
    special_coil,
    zone_coil,
)
from .entity import InimItemEntity, InimPrimeEntity, prune_entities


async def async_setup_entry(
    hass: HomeAssistant,
    entry: InimPrimeConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Bypass switch per enabled zone, command switch per enabled output."""
    coordinator = entry.runtime_data
    entities: list[SwitchEntity] = []
    if coordinator.commands_enabled:
        names = parse_names(entry.options.get(CONF_NAMES))
        for n in coordinator.zones:
            entities.append(
                InimZoneBypassSwitch(coordinator, entry, "z", n, names.get(f"z{n}"))
            )
        for n in coordinator.zones_d:
            entities.append(
                InimZoneBypassSwitch(coordinator, entry, "d", n, names.get(f"d{n}"))
            )
        for n in coordinator.outputs:
            entities.append(InimOutputSwitch(coordinator, entry, n, names.get(f"o{n}")))
        for key in coordinator.special_outputs:
            entities.append(InimSpecialOutputSwitch(coordinator, entry, key))

    prune_entities(hass, entry, "switch", (e.unique_id for e in entities))
    async_add_entities(entities)


class InimZoneBypassSwitch(InimItemEntity, SwitchEntity):
    """ON = zone bypassed (coil ON), OFF = zone active again (coil OFF)."""

    _attr_icon = "mdi:shield-off"

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        key: str,
        number: int,
        custom_name: str | None,
    ) -> None:
        super().__init__(coordinator, entry, key, number)
        self._attr_name = f"{custom_name or default_name(key, number)} esclusione"
        self._attr_unique_id = f"{entry.entry_id}_bypass_{key}{number}"

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return None if raw is None else decode_zone(raw)[1]["bypassed"]

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "inim_type": "zone_bypass",
            "number": self._number,
            "label": f"{self._number}{'D' if self._key == 'd' else ''}",
            "kind": "d" if self._key == "d" else "main",
        }

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Bypass the zone."""
        await self.coordinator.async_write_coil(zone_coil(self._key, self._number), True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Unbypass the zone."""
        await self.coordinator.async_write_coil(zone_coil(self._key, self._number), False)


class InimOutputSwitch(InimItemEntity, SwitchEntity):
    """Output T<n>: coil ON/OFF, state from the output status register."""

    _attr_icon = "mdi:electric-switch"

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        number: int,
        custom_name: str | None,
    ) -> None:
        super().__init__(coordinator, entry, "o", number)
        self._output_name = custom_name or default_name("o", number)
        self._attr_name = self._output_name
        self._attr_unique_id = f"{entry.entry_id}_out_{number}"

    @property
    def available(self) -> bool:
        raw = self._raw
        return super().available and raw is not None and decode_output(raw)[0]

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return None if raw is None else decode_output(raw)[1] != 0

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        raw = self._raw
        attrs: dict[str, Any] = {
            "inim_type": "output",
            "number": self._number,
            "label": str(self._number),
            "output_name": self._output_name,
        }
        if raw is not None:
            attrs["value"] = decode_output(raw)[1]
            attrs["raw"] = raw
        return attrs

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.async_write_coil(output_coil(self._number), True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.async_write_coil(output_coil(self._number), False)


class InimSpecialOutputSwitch(InimPrimeEntity, SwitchEntity):
    """RELAY / OC1 / OC2 / AUX1 / AUX2 of the panel board."""

    _attr_icon = "mdi:electric-switch"

    def __init__(
        self, coordinator: InimPrimeCoordinator, entry: InimPrimeConfigEntry, key: str
    ) -> None:
        super().__init__(coordinator, entry)
        self._index, self._label = SPECIAL_OUTPUTS[key]
        self._attr_name = f"Uscita {self._label}"
        self._attr_unique_id = f"{entry.entry_id}_special_{key}"

    @property
    def _raw(self) -> int | None:
        return (self.coordinator.data or {}).get("s", {}).get(0)

    @property
    def available(self) -> bool:
        return super().available and self._raw is not None

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return None if raw is None else bool((raw >> self._index) & 1)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "inim_type": "output",
            "label": self._label,
            "output_name": self._label,
            "number": 10000 + self._index,
        }

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.async_write_coil(special_coil(self._index), True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.async_write_coil(special_coil(self._index), False)
