"""Partition arming control for INIM Prime."""

from __future__ import annotations

from typing import Any

from homeassistant.components.alarm_control_panel import (
    AlarmControlPanelEntity,
    AlarmControlPanelEntityFeature,
    AlarmControlPanelState,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import InimPrimeConfigEntry
from .const import CONF_NAMES
from .coordinator import InimPrimeCoordinator
from .decode import (
    decode_partition,
    default_name,
    parse_names,
    partition_mode,
    partition_mode_value,
    partition_register,
)
from .entity import InimItemEntity, prune_entities

STATE_MAP = {
    "disarmed": AlarmControlPanelState.DISARMED,
    "away": AlarmControlPanelState.ARMED_AWAY,
    "stay": AlarmControlPanelState.ARMED_HOME,
    "instant": AlarmControlPanelState.ARMED_NIGHT,
    "alarm": AlarmControlPanelState.TRIGGERED,
}


async def async_setup_entry(
    hass: HomeAssistant,
    entry: InimPrimeConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """One alarm panel for every partition enabled for reading."""
    coordinator = entry.runtime_data
    entities: list[InimPartitionPanel] = []
    if coordinator.commands_enabled:
        names = parse_names(entry.options.get(CONF_NAMES))
        for n in coordinator.partitions:
            entities.append(InimPartitionPanel(coordinator, entry, n, names.get(f"p{n}")))

    prune_entities(hass, entry, "alarm_control_panel", (e.unique_id for e in entities))
    async_add_entities(entities)


class InimPartitionPanel(InimItemEntity, AlarmControlPanelEntity):
    """Partition: total (away), partial (stay), instant (mapped to 'night'), disarm."""

    _attr_supported_features = (
        AlarmControlPanelEntityFeature.ARM_AWAY
        | AlarmControlPanelEntityFeature.ARM_HOME
        | AlarmControlPanelEntityFeature.ARM_NIGHT
    )
    _attr_code_arm_required = False
    _attr_code_format = None

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        number: int,
        custom_name: str | None,
    ) -> None:
        super().__init__(coordinator, entry, "p", number)
        self._attr_name = f"{custom_name or default_name('p', number)} comando"
        self._attr_unique_id = f"{entry.entry_id}_panel_p{number}"

    @property
    def alarm_state(self) -> AlarmControlPanelState | None:
        raw = self._raw
        if raw is None:
            return None
        return STATE_MAP.get(decode_partition(raw)[0])

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        attrs: dict[str, Any] = {"inim_type": "partition", "number": self._number}
        raw = self._raw
        if raw is not None:
            flags = decode_partition(raw)[1]
            attrs.update(flags)
            attrs["mode"] = partition_mode(flags)
        return attrs

    async def _command(self, mode: str) -> None:
        await self.coordinator.async_write_register(
            partition_register(self._number), partition_mode_value(mode)
        )

    async def async_alarm_arm_away(self, code: str | None = None) -> None:
        await self._command("away")

    async def async_alarm_arm_home(self, code: str | None = None) -> None:
        await self._command("stay")

    async def async_alarm_arm_night(self, code: str | None = None) -> None:
        await self._command("instant")

    async def async_alarm_disarm(self, code: str | None = None) -> None:
        await self._command("disarm")
