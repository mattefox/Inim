"""Thin async Modbus TCP wrapper for INIM Prime."""

from __future__ import annotations

import asyncio
import inspect
import logging

from pymodbus.client import AsyncModbusTcpClient
from pymodbus.exceptions import ModbusException

_LOGGER = logging.getLogger(__name__)

READ_TIMEOUT = 20
SCAN_CHUNK = 50


class PrimeError(Exception):
    """Base error."""


class PrimeConnectionError(PrimeError):
    """The panel / gateway cannot be reached."""


class PrimeModbusError(PrimeError):
    """The device answered with a Modbus exception (e.g. illegal address)."""


def _unit_kwarg() -> str:
    """pymodbus renamed 'slave' to 'device_id' in 3.10: detect it."""
    try:
        params = inspect.signature(
            AsyncModbusTcpClient.read_holding_registers
        ).parameters
    except (TypeError, ValueError):
        return "slave"
    if "device_id" in params:
        return "device_id"
    if "slave" in params:
        return "slave"
    return "unit"


class PrimeModbusClient:
    """Serialised, auto-reconnecting Modbus TCP client."""

    def __init__(self, host: str, port: int, slave: int, offset: int = 0) -> None:
        self._host = host
        self._port = port
        self._slave = slave
        self._offset = offset
        self._client: AsyncModbusTcpClient | None = None
        self._lock = asyncio.Lock()
        self._unit_kw = _unit_kwarg()

    async def _ensure_connected(self) -> AsyncModbusTcpClient:
        if self._client is None:
            self._client = AsyncModbusTcpClient(
                self._host, port=self._port, timeout=5, retries=1
            )
        if not self._client.connected:
            try:
                async with asyncio.timeout(READ_TIMEOUT):
                    ok = await self._client.connect()
            except (OSError, TimeoutError, ModbusException) as err:
                raise PrimeConnectionError(
                    f"connessione TCP a {self._host}:{self._port} fallita ({err!r})"
                ) from err
            if not ok or not self._client.connected:
                raise PrimeConnectionError(
                    f"connessione TCP a {self._host}:{self._port} rifiutata o host "
                    "non raggiungibile (controlla IP, porta e che il Modbus TCP sia attivo)"
                )
        return self._client

    async def _drop(self) -> None:
        if self._client is not None:
            try:
                result = self._client.close()
                if inspect.isawaitable(result):
                    await result
            except Exception:  # noqa: BLE001
                pass
            self._client = None

    async def read(self, address: int, count: int) -> list[int]:
        """Read `count` holding registers starting at documented `address`."""
        async with self._lock:
            client = await self._ensure_connected()
            try:
                async with asyncio.timeout(READ_TIMEOUT):
                    response = await client.read_holding_registers(
                        address + self._offset,
                        count=count,
                        **{self._unit_kw: self._slave},
                    )
            except (OSError, TimeoutError, ModbusException) as err:
                await self._drop()
                raise PrimeConnectionError(
                    f"TCP aperta ma nessuna risposta Modbus da {self._host}:{self._port} "
                    f"(ID unità {self._slave}): {err!r}"
                ) from err
            if response.isError():
                raise PrimeModbusError(
                    f"Modbus error reading {count} registers at {address}: {response}"
                )
            return list(response.registers)

    async def read_input(self, address: int, count: int) -> list[int]:
        """Diagnostic: read input registers (function 0x04)."""
        async with self._lock:
            client = await self._ensure_connected()
            try:
                async with asyncio.timeout(READ_TIMEOUT):
                    response = await client.read_input_registers(
                        address + self._offset,
                        count=count,
                        **{self._unit_kw: self._slave},
                    )
            except (OSError, TimeoutError, ModbusException) as err:
                raise PrimeModbusError(f"lettura input registers fallita: {err!r}") from err
            if response.isError():
                raise PrimeModbusError(f"errore Modbus (0x04) a {address}: {response}")
            return list(response.registers)

    async def write_coil(self, address: int, value: bool) -> None:
        """Write a single coil (function 0x05) at documented `address`."""
        async with self._lock:
            client = await self._ensure_connected()
            try:
                async with asyncio.timeout(READ_TIMEOUT):
                    response = await client.write_coil(
                        address + self._offset,
                        value,
                        **{self._unit_kw: self._slave},
                    )
            except (OSError, TimeoutError, ModbusException) as err:
                await self._drop()
                raise PrimeConnectionError(
                    f"nessuna risposta Modbus scrivendo la coil {address}: {err!r}"
                ) from err
            if response.isError():
                raise PrimeModbusError(
                    f"la centrale ha rifiutato la scrittura della coil {address}: {response}"
                )

    async def write_register(self, address: int, value: int) -> None:
        """Write a single holding register (function 0x06) at documented `address`."""
        async with self._lock:
            client = await self._ensure_connected()
            try:
                async with asyncio.timeout(READ_TIMEOUT):
                    response = await client.write_register(
                        address + self._offset,
                        value,
                        **{self._unit_kw: self._slave},
                    )
            except (OSError, TimeoutError, ModbusException) as err:
                await self._drop()
                raise PrimeConnectionError(
                    f"nessuna risposta Modbus scrivendo il registro {address}: {err!r}"
                ) from err
            if response.isError():
                raise PrimeModbusError(
                    f"la centrale ha rifiutato la scrittura del registro {address}: {response}"
                )

    async def async_close(self) -> None:
        """Close the connection."""
        async with self._lock:
            await self._drop()


async def async_scan_configured(
    client: PrimeModbusClient, base: int, total: int, no_conf_bit: int
) -> list[int]:
    """Return the numbers (1..total) whose status register is not 'No conf'.

    Chunks the nonexistent/unsupported ranges away: a chunk that the panel
    rejects is simply treated as not configured.
    """
    found: list[int] = []
    for first in range(1, total + 1, SCAN_CHUNK):
        count = min(SCAN_CHUNK, total - first + 1)
        try:
            regs = await client.read(base + first - 1, count)
        except PrimeModbusError:
            continue
        for i, raw in enumerate(regs):
            if not (raw >> no_conf_bit) & 1:
                found.append(first + i)
    return found
