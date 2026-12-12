"""Config and options flow for INIM Prime."""

from __future__ import annotations

import logging
from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.const import CONF_HOST, CONF_PORT
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
)

from .const import (
    ADDR_OUTPUT,
    ADDR_PARTITION,
    ADDR_ZONE,
    CONF_ADDRESS_OFFSET,
    CONF_ZONE_TYPES,
    ZONE_TYPES,
    CONF_OUTPUTS,
    CONF_SPECIAL_OUTPUTS,
    MAX_OUTPUTS,
    OUTPUT_NOCONF_BIT,
    SPECIAL_OUTPUTS,
    CONF_COMMANDS,
    CONF_DISCOVER,
    CONF_FAULTS,
    CONF_FAULTS_ALL,
    CONF_NAMES,
    CONF_PARTITIONS,
    CONF_SCAN_INTERVAL,
    CONF_SLAVE,
    CONF_ZONES,
    CONF_ZONES_D,
    DEFAULT_ADDRESS_OFFSET,
    DEFAULT_PORT,
    DEFAULT_SCAN_INTERVAL,
    DEFAULT_SLAVE,
    DOMAIN,
    MAX_PARTITIONS,
    MAX_ZONES,
)
from .decode import format_ranges, parse_ranges
from .faults import FAULTS
from .modbus import (
    PrimeConnectionError,
    PrimeModbusClient,
    PrimeModbusError,
    async_scan_configured,
)

_LOGGER = logging.getLogger(__name__)

USER_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_HOST): str,
        vol.Required(CONF_PORT, default=DEFAULT_PORT): vol.All(
            vol.Coerce(int), vol.Range(min=1, max=65535)
        ),
        vol.Required(CONF_SLAVE, default=DEFAULT_SLAVE): vol.All(
            vol.Coerce(int), vol.Range(min=0, max=247)
        ),
    }
)

OPTIONS_SCHEMA = vol.Schema(
    {
        vol.Optional(CONF_PARTITIONS): TextSelector(),
        vol.Optional(CONF_ZONES): TextSelector(),
        vol.Optional(CONF_ZONES_D): TextSelector(),
        vol.Optional(CONF_OUTPUTS): TextSelector(),
        vol.Optional(CONF_SPECIAL_OUTPUTS, default=[]): SelectSelector(
            SelectSelectorConfig(
                options=[
                    SelectOptionDict(value=key, label=label)
                    for key, (_idx, label) in SPECIAL_OUTPUTS.items()
                ],
                multiple=True,
                mode=SelectSelectorMode.DROPDOWN,
            )
        ),
        vol.Optional(CONF_FAULTS_ALL, default=False): BooleanSelector(),
        vol.Optional(CONF_FAULTS, default=[]): SelectSelector(
            SelectSelectorConfig(
                options=[
                    SelectOptionDict(value=key, label=label)
                    for key, _w, _b, label, _p in FAULTS
                ],
                multiple=True,
                mode=SelectSelectorMode.DROPDOWN,
            )
        ),
        vol.Optional(CONF_COMMANDS, default=True): BooleanSelector(),
        vol.Optional(CONF_NAMES): TextSelector(TextSelectorConfig(multiline=True)),
        vol.Optional(CONF_SCAN_INTERVAL, default=DEFAULT_SCAN_INTERVAL): NumberSelector(
            NumberSelectorConfig(
                min=1,
                max=300,
                step=1,
                mode=NumberSelectorMode.BOX,
                unit_of_measurement="s",
            )
        ),
        vol.Optional(
            CONF_ADDRESS_OFFSET, default=DEFAULT_ADDRESS_OFFSET
        ): NumberSelector(
            NumberSelectorConfig(min=-5, max=5, step=1, mode=NumberSelectorMode.BOX)
        ),
        vol.Optional(CONF_DISCOVER, default=False): BooleanSelector(),
    }
)


class InimPrimeConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle the initial connection setup."""

    VERSION = 1

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return InimPrimeOptionsFlow()

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        placeholders: dict[str, str] = {"error": ""}
        if user_input is not None:
            await self.async_set_unique_id(
                f"{user_input[CONF_HOST]}:{user_input[CONF_PORT]}:{user_input[CONF_SLAVE]}"
            )
            self._abort_if_unique_id_configured()
            client = PrimeModbusClient(
                user_input[CONF_HOST], user_input[CONF_PORT], user_input[CONF_SLAVE]
            )
            try:
                await client.read(ADDR_PARTITION, 1)
            except PrimeConnectionError as err:
                _LOGGER.warning("INIM Prime connection test failed: %s", err)
                errors["base"] = "cannot_connect"
                placeholders["error"] = str(err)
            except PrimeModbusError as err:
                _LOGGER.warning("INIM Prime Modbus error: %s", err)
                errors["base"] = "modbus_error"
                placeholders["error"] = str(err)
            finally:
                await client.async_close()
            if not errors:
                return self.async_create_entry(
                    title=f"INIM Prime ({user_input[CONF_HOST]})",
                    data=user_input,
                    options={
                        CONF_SCAN_INTERVAL: DEFAULT_SCAN_INTERVAL,
                        CONF_ADDRESS_OFFSET: DEFAULT_ADDRESS_OFFSET,
                    },
                )
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(USER_SCHEMA, user_input),
            errors=errors,
            description_placeholders=placeholders,
        )


class InimPrimeOptionsFlow(OptionsFlow):
    """Choose which partitions / zones are polled."""

    def __init__(self) -> None:
        self._suggested: dict[str, Any] | None = None
        self._options: dict[str, Any] = {}

    async def _discover(self, user_input: dict[str, Any]) -> dict[str, str]:
        """One-off scan of the panel: return the configured partitions/zones."""
        data = self.config_entry.data
        client = PrimeModbusClient(
            data[CONF_HOST],
            data[CONF_PORT],
            data[CONF_SLAVE],
            int(user_input.get(CONF_ADDRESS_OFFSET, DEFAULT_ADDRESS_OFFSET)),
        )
        try:
            partitions = await async_scan_configured(
                client, ADDR_PARTITION, MAX_PARTITIONS, 9
            )
            zones = await async_scan_configured(client, ADDR_ZONE, MAX_ZONES, 6)
            outputs = await async_scan_configured(
                client, ADDR_OUTPUT, MAX_OUTPUTS, OUTPUT_NOCONF_BIT
            )
        finally:
            await client.async_close()
        return {
            CONF_PARTITIONS: format_ranges(partitions),
            CONF_ZONES: format_ranges(zones),
            CONF_OUTPUTS: format_ranges(outputs),
        }

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> Any:
        errors: dict[str, str] = {}

        if user_input is not None:
            if user_input.get(CONF_DISCOVER):
                try:
                    found = await self._discover(user_input)
                except (PrimeConnectionError, PrimeModbusError):
                    errors["base"] = "cannot_connect"
                else:
                    user_input = {**user_input, **found, CONF_DISCOVER: False}
                self._suggested = user_input
            else:
                for key, maximum, err in (
                    (CONF_PARTITIONS, MAX_PARTITIONS, "invalid_partitions"),
                    (CONF_ZONES, MAX_ZONES, "invalid_zones"),
                    (CONF_ZONES_D, MAX_ZONES, "invalid_zones_d"),
                    (CONF_OUTPUTS, MAX_OUTPUTS, "invalid_outputs"),
                ):
                    try:
                        parse_ranges(user_input.get(key), maximum)
                    except ValueError:
                        errors[key] = err
                if not errors:
                    self._options = {
                            CONF_PARTITIONS: (user_input.get(CONF_PARTITIONS) or "").strip(),
                            CONF_ZONES: (user_input.get(CONF_ZONES) or "").strip(),
                            CONF_ZONES_D: (user_input.get(CONF_ZONES_D) or "").strip(),
                            CONF_OUTPUTS: (user_input.get(CONF_OUTPUTS) or "").strip(),
                            CONF_SPECIAL_OUTPUTS: list(
                                user_input.get(CONF_SPECIAL_OUTPUTS) or []
                            ),
                            CONF_NAMES: user_input.get(CONF_NAMES) or "",
                            CONF_FAULTS_ALL: bool(user_input.get(CONF_FAULTS_ALL, False)),
                            CONF_FAULTS: list(user_input.get(CONF_FAULTS) or []),
                            CONF_COMMANDS: bool(user_input.get(CONF_COMMANDS, True)),
                            CONF_SCAN_INTERVAL: int(
                                user_input.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
                            ),
                            CONF_ADDRESS_OFFSET: int(
                                user_input.get(CONF_ADDRESS_OFFSET, DEFAULT_ADDRESS_OFFSET)
                            ),
                    }
                    return await self.async_step_types()
                self._suggested = user_input

        suggested = self._suggested or dict(self.config_entry.options)
        return self.async_show_form(
            step_id="init",
            data_schema=self.add_suggested_values_to_schema(OPTIONS_SCHEMA, suggested),
            errors=errors,
        )

    async def async_step_types(
        self, user_input: dict[str, Any] | None = None
    ) -> Any:
        """Second step: assign a sensor type (icon) to the zones."""
        errors: dict[str, str] = {}
        current: dict[str, Any] = dict(
            self.config_entry.options.get(CONF_ZONE_TYPES) or {}
        )
        if user_input is not None:
            seen: dict[int, str] = {}
            for key in ZONE_TYPES:
                text = (user_input.get(key) or "").strip()
                try:
                    numbers = parse_ranges(text, MAX_ZONES)
                except ValueError:
                    errors[key] = "invalid_range"
                    continue
                for n in numbers:
                    if n in seen and seen[n] != key:
                        errors[key] = "type_overlap"
                        break
                    seen[n] = key
            if not errors:
                types = {
                    key: (user_input.get(key) or "").strip()
                    for key in ZONE_TYPES
                    if (user_input.get(key) or "").strip()
                }
                return self.async_create_entry(
                    data={**self._options, CONF_ZONE_TYPES: types}
                )
            current = dict(user_input)

        schema = vol.Schema({vol.Optional(key): TextSelector() for key in ZONE_TYPES})
        return self.async_show_form(
            step_id="types",
            data_schema=self.add_suggested_values_to_schema(schema, current),
            errors=errors,
        )
