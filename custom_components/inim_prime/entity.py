"""Shared entity helpers for INIM Prime."""

from __future__ import annotations

from collections.abc import Iterable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import InimPrimeCoordinator


class InimPrimeEntity(CoordinatorEntity[InimPrimeCoordinator]):
    """Base entity bound to the single INIM Prime device."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: InimPrimeCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name="INIM Prime",
            manufacturer="INIM Electronics",
            model="Prime",
        )


class InimItemEntity(InimPrimeEntity):
    """Entity tied to a partition ('p'), zone ('z') or D zone ('d')."""

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: ConfigEntry,
        key: str,
        number: int,
    ) -> None:
        super().__init__(coordinator, entry)
        self._key = key
        self._number = number

    @property
    def _raw(self) -> int | None:
        if not self.coordinator.data:
            return None
        return self.coordinator.data[self._key].get(self._number)

    @property
    def available(self) -> bool:
        return super().available and self._raw is not None


def prune_entities(
    hass: HomeAssistant, entry: ConfigEntry, domain: str, wanted: Iterable[str | None]
) -> None:
    """Remove registry entries of this platform that are no longer enabled."""
    keep = set(wanted)
    registry = er.async_get(hass)
    for reg in er.async_entries_for_config_entry(registry, entry.entry_id):
        if reg.domain == domain and reg.unique_id not in keep:
            registry.async_remove(reg.entity_id)
