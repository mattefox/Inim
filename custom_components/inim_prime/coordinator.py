"""Data coordinator for INIM Prime."""

from __future__ import annotations

import asyncio
from datetime import timedelta
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .const import (
    ADDR_FAULTS,
    ADDR_OUTPUT,
    ADDR_PARTITION,
    ADDR_SPECIAL_STATUS,
    CONF_OUTPUTS,
    CONF_SPECIAL_OUTPUTS,
    MAX_OUTPUTS,
    SPECIAL_OUTPUTS,
    ADDR_ZONE,
    ADDR_ZONE_D,
    CONF_COMMANDS,
    CONF_FAULTS,
    CONF_FAULTS_ALL,
    CONF_PARTITIONS,
    CONF_SCAN_INTERVAL,
    CONF_ZONES,
    CONF_ZONES_D,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    MAX_PARTITIONS,
    MAX_ZONES,
)
from .decode import (
    build_blocks,
    decode_partition,
    decode_zone,
    parse_ranges,
    partition_mode,
    partition_mode_value,
    resolve_zone_state,
)
from .faults import FAULT_KEYS
from .modbus import (
    PrimeConnectionError,
    PrimeError,
    PrimeModbusClient,
    PrimeModbusError,
)

_LOGGER = logging.getLogger(__name__)

# Seconds to wait after a command before re-reading the panel
COMMAND_SETTLE = 1.0
# Second read-back after a command, in case the panel is slow to update
RECHECK_DELAY = 3.0


def _safe_ranges(text: str | None, maximum: int) -> list[int]:
    try:
        return parse_ranges(text, maximum)
    except ValueError:
        return []


class InimPrimeCoordinator(DataUpdateCoordinator[dict[str, dict[int, int]]]):
    """Polls only the partitions / zones / faults the user enabled."""

    config_entry: ConfigEntry

    def __init__(
        self, hass: HomeAssistant, entry: ConfigEntry, client: PrimeModbusClient
    ) -> None:
        interval = int(entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL))
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=timedelta(seconds=max(1, interval)),
        )
        self.client = client
        opts = entry.options
        self.partitions = _safe_ranges(opts.get(CONF_PARTITIONS), MAX_PARTITIONS)
        self.zones = _safe_ranges(opts.get(CONF_ZONES), MAX_ZONES)
        self.zones_d = _safe_ranges(opts.get(CONF_ZONES_D), MAX_ZONES)
        self.commands_enabled = bool(opts.get(CONF_COMMANDS, True))
        self.outputs = _safe_ranges(opts.get(CONF_OUTPUTS), MAX_OUTPUTS)
        self.special_outputs = [
            k for k in SPECIAL_OUTPUTS if k in set(opts.get(CONF_SPECIAL_OUTPUTS) or [])
        ]

        selected = set(opts.get(CONF_FAULTS) or [])
        all_faults = bool(opts.get(CONF_FAULTS_ALL, False))
        self.fault_keys = [k for k in FAULT_KEYS if all_faults or k in selected]
        self._fault_warned: set[int] = set()

        # Zone alarm tracking: an open zone is an "alarm" only while the system
        # is armed; after disarming it becomes "alarm memory" until a reset.
        self.zone_states: dict[tuple[str, int], str] = {}
        self._zone_ready: dict[tuple[str, int], bool] = {}
        self._zone_alarm: set[tuple[str, int]] = set()
        self._zone_memory: set[tuple[str, int]] = set()
        self._was_armed = False
        self._fault_skip = 0  # polls to skip after an invalid fault read
        self._fb: dict[int, int] = {}
        self._fb_tried = False
        self._fb_input: list[str] = []

    def _update_zone_states(self, data: dict[str, dict[int, int]]) -> None:
        armed = any(
            partition_mode(decode_partition(raw)[1]) != "disarmed"
            for raw in data["p"].values()
        )
        if armed and not self._was_armed:
            self._zone_memory.clear()  # new arming clears old memories
        if self._was_armed and not armed:
            self._zone_memory |= self._zone_alarm
            self._zone_alarm.clear()
        self._was_armed = armed

        states: dict[tuple[str, int], str] = {}
        for key in ("z", "d"):
            for number, raw in data[key].items():
                k = (key, number)
                flags = decode_zone(raw)[1]
                ready = flags["ready"] and not flags["alarm"]
                prev = self._zone_ready.get(k)
                if (
                    armed
                    and not ready
                    and not flags["bypassed"]
                    and not flags["no_conf"]
                    and (prev is True or (prev is None and flags["alarm"]))
                ):
                    self._zone_alarm.add(k)
                if flags["bypassed"]:
                    self._zone_alarm.discard(k)
                self._zone_ready[k] = ready
                states[k] = resolve_zone_state(
                    flags, k in self._zone_alarm, k in self._zone_memory
                )
        self.zone_states = states

    def clear_zone_memory(self) -> None:
        """Forget alarm memories (partition reset)."""
        self._zone_memory.clear()

    async def _async_update_data(self) -> dict[str, dict[int, int]]:
        data: dict[str, dict[int, int]] = {"p": {}, "z": {}, "d": {}, "o": {}, "s": {}, "f": {}, "fb": {}}
        plan = (
            ("p", self.partitions, ADDR_PARTITION),
            ("z", self.zones, ADDR_ZONE),
            ("d", self.zones_d, ADDR_ZONE_D),
            ("o", self.outputs, ADDR_OUTPUT),
        )
        try:
            for key, numbers, base in plan:
                for first, last in build_blocks(numbers):
                    regs = await self.client.read(base + first - 1, last - first + 1)
                    for i, raw in enumerate(regs):
                        data[key][first + i] = raw

            if self.special_outputs:
                try:
                    data["s"] = {0: (await self.client.read(ADDR_SPECIAL_STATUS, 1))[0]}
                except PrimeModbusError as err:
                    _LOGGER.debug("Lettura uscite speciali non riuscita: %s", err)

            if self.fault_keys and self._fault_skip > 0:
                self._fault_skip -= 1
                data["fb"] = self._fb
            elif self.fault_keys:
                # Fault words are at 5100, 5102 and 5104: the registers in
                # between are not documented, so read each word on its own
                # and tolerate a rejected one.
                words: dict[int, int] = {}
                if not self._fb_tried:
                    # Diagnostic, done once only: the whole block, including
                    # undocumented words (a repeated read would slow polling)
                    self._fb_tried = True
                    try:
                        self._fb = dict(
                            enumerate(await self.client.read(ADDR_FAULTS, 6))
                        )
                    except PrimeModbusError as err:
                        _LOGGER.debug("Lettura blocco guasti 5100-5105 non riuscita: %s", err)
                data["fb"] = self._fb
                for idx in range(3):
                    addr = ADDR_FAULTS + 2 * idx
                    try:
                        words[idx] = (await self.client.read(addr, 1))[0]
                    except PrimeModbusError as err:
                        if addr not in self._fault_warned:
                            _LOGGER.warning(
                                "Lettura del registro guasti %s non riuscita: %s",
                                addr,
                                err,
                            )
                            self._fault_warned.add(addr)
                if len(words) == 3 and len(set(words.values())) == 1 and words[0]:
                    # Three different registers cannot all hold the same
                    # non-zero word: the gateway is answering with a constant
                    # or with data from another area, not with real faults.
                    if -1 not in self._fault_warned:
                        _LOGGER.warning(
                            "I registri guasti 5100/5102/5104 hanno tutti il valore "
                            "0x%04X: lettura non valida, guasti ignorati.",
                            words[0],
                        )
                        self._fault_warned.add(-1)
                    words = {}
                    self._fault_skip = 10**9  # unsupported: stop polling until reload
                data["f"] = words
        except PrimeConnectionError as err:
            raise UpdateFailed(f"Connection error: {err}") from err
        except PrimeError as err:
            raise UpdateFailed(str(err)) from err
        self._update_zone_states(data)
        return data

    def _log_state(self, when: str) -> None:
        """Debug timeline of output/partition registers around a command."""
        if _LOGGER.isEnabledFor(logging.DEBUG) and self.data:
            _LOGGER.debug(
                "Dopo il comando (%s): uscite=%s speciali(4900)=%s settori=%s",
                when,
                {n: hex(v) for n, v in self.data["o"].items()},
                {k: hex(v) for k, v in self.data["s"].items()},
                {n: hex(v) for n, v in self.data["p"].items()},
            )

    def _schedule_recheck(self) -> None:
        """Re-read the states a few seconds later, for slow outputs/partitions."""

        async def _later() -> None:
            await asyncio.sleep(RECHECK_DELAY)
            await self.async_refresh()
            self._log_state(f"+{COMMAND_SETTLE + RECHECK_DELAY:.0f}s")

        self.config_entry.async_create_background_task(
            self.hass, _later(), "inim_prime_recheck"
        )

    async def async_write_coil(self, address: int, value: bool = True) -> None:
        """Send a command coil (zone bypass, outputs), then read the state back."""
        _LOGGER.debug("Scrittura coil %s = %s", address, value)
        try:
            await self.client.write_coil(address, value)
        except PrimeError as err:
            raise HomeAssistantError(f"INIM Prime: {err}") from err
        await asyncio.sleep(COMMAND_SETTLE)
        await self.async_refresh()
        self._log_state(f"+{COMMAND_SETTLE:.0f}s")
        self._schedule_recheck()

    async def async_write_register(self, address: int, value: int) -> None:
        """Write a command register (partition mode), then read the state back."""
        _LOGGER.debug("Scrittura registro %s = %s", address, value)
        try:
            await self.client.write_register(address, value)
        except PrimeError as err:
            raise HomeAssistantError(f"INIM Prime: {err}") from err
        if value == partition_mode_value("reset"):
            self.clear_zone_memory()
        await asyncio.sleep(COMMAND_SETTLE)
        await self.async_refresh()
        self._log_state(f"+{COMMAND_SETTLE:.0f}s")
        self._schedule_recheck()
