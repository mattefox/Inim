"""Binary sensors for the INIM Prime fault flags."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import InimPrimeConfigEntry
from .const import CONF_NAMES, SPECIAL_OUTPUTS
from .coordinator import InimPrimeCoordinator
from .decode import decode_output, decode_partition, default_name, parse_names
from .entity import InimItemEntity, InimPrimeEntity, prune_entities
from .faults import FAULT_BY_KEY, FAULT_GROUP_OF, active_problems, fault_flag


async def async_setup_entry(
    hass: HomeAssistant,
    entry: InimPrimeConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """One binary sensor per selected fault + an aggregate 'faults present'."""
    coordinator = entry.runtime_data
    entities: list[BinarySensorEntity] = []
    # Alarm flags of each enabled partition, so it is visible whether an alarm
    # is still running, only remembered, or already silenced.
    partition_names = parse_names(entry.options.get(CONF_NAMES))
    for n in coordinator.partitions:
        for flag, label in PARTITION_FLAGS:
            entities.append(
                InimPartitionFlagBinarySensor(
                    coordinator, entry, n, partition_names.get(f"p{n}"), flag, label
                )
            )
    if not coordinator.commands_enabled:
        # Read-only mode: outputs are exposed as binary sensors instead of switches
        names = parse_names(entry.options.get(CONF_NAMES))
        for n in coordinator.outputs:
            entities.append(InimOutputBinarySensor(coordinator, entry, n, names.get(f"o{n}")))
        for key in coordinator.special_outputs:
            entities.append(InimSpecialOutputBinarySensor(coordinator, entry, key))
    if coordinator.fault_keys:
        entities.append(InimAnyFaultBinarySensor(coordinator, entry))
        for key in coordinator.fault_keys:
            entities.append(InimFaultBinarySensor(coordinator, entry, key))

    prune_entities(hass, entry, "binary_sensor", (e.unique_id for e in entities))
    async_add_entities(entities)


PARTITION_FLAGS = (
    ("alarm", "allarme in corso"),
    ("alarm_memory", "memoria allarme"),
    ("tamper", "manomissione"),
)


class InimPartitionFlagBinarySensor(InimItemEntity, BinarySensorEntity):
    """Alarm / alarm memory / tamper bit of a partition."""

    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        number: int,
        custom_name: str | None,
        flag: str,
        label: str,
    ) -> None:
        super().__init__(coordinator, entry, "p", number)
        self._flag = flag
        self._attr_name = f"{custom_name or default_name('p', number)} {label}"
        self._attr_unique_id = f"{entry.entry_id}_pflag_{flag}_{number}"

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return None if raw is None else decode_partition(raw)[1][self._flag]


class InimOutputBinarySensor(InimItemEntity, BinarySensorEntity):
    """Read-only state of output T<n> (used when commands are disabled)."""

    def __init__(
        self,
        coordinator: InimPrimeCoordinator,
        entry: InimPrimeConfigEntry,
        number: int,
        custom_name: str | None,
    ) -> None:
        super().__init__(coordinator, entry, "o", number)
        self._attr_name = custom_name or default_name("o", number)
        self._attr_unique_id = f"{entry.entry_id}_outstate_{number}"

    @property
    def available(self) -> bool:
        raw = self._raw
        return super().available and raw is not None and decode_output(raw)[0]

    @property
    def is_on(self) -> bool | None:
        raw = self._raw
        return None if raw is None else decode_output(raw)[1] != 0


class InimSpecialOutputBinarySensor(InimPrimeEntity, BinarySensorEntity):
    """Read-only state of RELAY / OC1 / OC2 / AUX1 / AUX2."""

    def __init__(
        self, coordinator: InimPrimeCoordinator, entry: InimPrimeConfigEntry, key: str
    ) -> None:
        super().__init__(coordinator, entry)
        self._index, label = SPECIAL_OUTPUTS[key]
        self._attr_name = f"Uscita {label}"
        self._attr_unique_id = f"{entry.entry_id}_specialstate_{key}"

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


class InimFaultBinarySensor(InimPrimeEntity, BinarySensorEntity):
    """A single fault / status bit."""

    def __init__(
        self, coordinator: InimPrimeCoordinator, entry: InimPrimeConfigEntry, key: str
    ) -> None:
        super().__init__(coordinator, entry)
        self._fault_key = key
        _, word, bit, label, problem = FAULT_BY_KEY[key]
        self._attr_name = label
        self._attr_unique_id = f"{entry.entry_id}_f_{key}"
        if problem:
            self._attr_device_class = BinarySensorDeviceClass.PROBLEM
        self._attr_extra_state_attributes = {
            "inim_type": "fault",
            "register": 5100 + 2 * word,
            "bit": bit,
            "fault_key": key,
            "group": FAULT_GROUP_OF.get(key),
            "problem": problem,
        }

    @property
    def _words(self) -> dict[int, int]:
        return (self.coordinator.data or {}).get("f", {})

    @property
    def available(self) -> bool:
        # Available as long as the register holding this bit was read
        return super().available and fault_flag(self._words, self._fault_key) is not None

    @property
    def is_on(self) -> bool | None:
        return fault_flag(self._words, self._fault_key)


class InimAnyFaultBinarySensor(InimPrimeEntity, BinarySensorEntity):
    """On when at least one fault is active."""

    _attr_name = "Guasti presenti"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(
        self, coordinator: InimPrimeCoordinator, entry: InimPrimeConfigEntry
    ) -> None:
        super().__init__(coordinator, entry)
        self._attr_unique_id = f"{entry.entry_id}_faults_any"

    @property
    def _words(self) -> dict[int, int]:
        return (self.coordinator.data or {}).get("f", {})

    @property
    def available(self) -> bool:
        return super().available and bool(self._words)

    @property
    def is_on(self) -> bool | None:
        if not self._words:
            return None
        return bool(active_problems(self._words))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"inim_type": "faults_any", "active_faults": active_problems(self._words)}
