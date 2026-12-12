"""Partition reset buttons for INIM Prime."""

from __future__ import annotations

from typing import Any

from homeassistant.components.button import ButtonEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import InimPrimeConfigEntry
from .const import CONF_NAMES
from .coordinator import InimPrimeCoordinator
from .decode import default_name, parse_names, partition_mode_value, partition_register
from .entity import InimItemEntity, prune_entities


async def async_setup_entry(
    hass: HomeAssistant,
    entry: InimPrimeConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """One reset button for every partition enabled for reading."""
    coordinator = entry.runtime_data
    entities: list[InimPartitionResetButton] = []
    if coordinator.commands_enabled:
        names = parse_names(entry.options.get(CONF_NAMES))
        for n in coordinator.partitions:
            entities.append(
                InimPartitionResetButton(coordinator, entry, n, names.get(f"p{n}"))
            )

    prune_entities(hass, entry, "button", (e.unique_id for e in entities))
    async_add_entities(entities)


class InimPartitionResetButton(InimItemEntity, ButtonEntity):
    """Reset (clear alarm memory) of a partition."""

    _attr_icon = "mdi:restart-alert"

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        number: int,
        custom_name: str | None,
    ) -> None:
        super().__init__(coordinator, entry, "p", number)
        self._attr_name = f"{custom_name or default_name('p', number)} reset"
        self._attr_unique_id = f"{entry.entry_id}_reset_p{number}"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"inim_type": "partition_reset", "number": self._number}

    async def async_press(self) -> None:
        await self.coordinator.async_write_register(
            partition_register(self._number), partition_mode_value("reset")
        )
