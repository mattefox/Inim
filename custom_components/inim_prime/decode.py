"""Decoding helpers for INIM Prime status registers and option strings."""

from __future__ import annotations

import re

from .const import (
    ADDR_PARTITION_MODE,
    COIL_OUTPUT,
    COIL_SPECIAL,
    COIL_ZONE,
    COIL_ZONE_D,
    MAX_ZONES,
    OUTPUT_NOCONF_BIT,
    PARTITION_BITS,
    PARTITION_MODE_VALUES,
    ZONE_BITS,
)


def zone_coil(key: str, number: int) -> int:
    """Coil address that bypasses/unbypasses a zone ('z' main, 'd' = D zones)."""
    return (COIL_ZONE_D if key == "d" else COIL_ZONE) + number - 1


def partition_register(number: int) -> int:
    """Write-single-register address of the arming mode of a partition."""
    return ADDR_PARTITION_MODE + number - 1


def partition_mode_value(mode: str) -> int:
    """Value to write: 1=away, 2=stay, 3=instant, 4=disarm, 5=reset."""
    return PARTITION_MODE_VALUES[mode]


def output_coil(number: int) -> int:
    """Coil address that switches output T<number> ON/OFF."""
    return COIL_OUTPUT + number - 1


def special_coil(index: int) -> int:
    """Coil of a special output (0=RELAY, 1=OC1, 2=OC2, 3=AUX1, 4=AUX2)."""
    return COIL_SPECIAL + index


def decode_output(raw: int) -> tuple[bool, int]:
    """Return (configured, value) for an output status register.

    `value` is the low byte: 0 = OFF, non-zero = ON (0..100 for analog outputs).
    """
    configured = not (raw >> OUTPUT_NOCONF_BIT) & 1
    return configured, raw & 0xFF


def default_name(key: str, number: int) -> str:
    """Default entity label for a partition ('p'), zone ('z'/'d') or output ('o')."""
    if key == "p":
        return f"Settore {number}"
    if key == "o":
        return f"Uscita {number}"
    return f"Zona {number}{'D' if key == 'd' else ''}"


def _flags(raw: int, bits: dict[str, int]) -> dict[str, bool]:
    return {name: bool((raw >> bit) & 1) for name, bit in bits.items()}


def decode_zone(raw: int) -> tuple[str, dict[str, bool]]:
    """Return (state, flags) for a zone status register."""
    f = _flags(raw, ZONE_BITS)
    if f["no_conf"]:
        state = "not_configured"
    elif f["bypassed"]:
        # An excluded zone is shown as excluded even if it is open / in alarm
        state = "bypassed"
    elif f["alarm"]:
        state = "alarm"
    elif f["tamper"]:
        state = "tamper"
    elif f["alarm_memory"]:
        state = "alarm_memory"
    elif f["tamper_memory"]:
        state = "tamper_memory"
    elif f["ready"]:
        state = "ready"
    else:
        state = "not_ready"
    return state, f


def resolve_zone_state(
    flags: dict[str, bool], alarmed: bool, memory: bool
) -> str:
    """Final zone state given the raw flags and the tracked alarm context.

    `alarmed`: the zone opened while the system was armed (alarm in progress).
    `memory`: the zone alarmed before the system was disarmed (until reset).
    A zone that is merely open while disarmed is simply "not ready".
    """
    if flags["no_conf"]:
        return "not_configured"
    if flags["bypassed"]:
        return "bypassed"
    if alarmed:
        return "alarm"
    if flags["tamper"]:
        return "tamper"
    if memory or flags["alarm_memory"]:
        return "alarm_memory"
    if flags["tamper_memory"]:
        return "tamper_memory"
    if flags["ready"] and not flags["alarm"]:
        return "ready"
    return "not_ready"


def decode_partition(raw: int) -> tuple[str, dict[str, bool]]:
    """Return (state, flags) for a partition status register."""
    f = _flags(raw, PARTITION_BITS)
    if f["no_conf"]:
        state = "not_configured"
    elif f["alarm"]:
        state = "alarm"
    elif f["away"]:
        state = "away"
    elif f["stay"]:
        state = "stay"
    elif f["instant"]:
        state = "instant"
    elif f["disarmed"]:
        state = "disarmed"
    else:
        state = "disarmed"
    return state, f


def partition_mode(flags: dict[str, bool]) -> str:
    """Arming mode of a partition, independent of any alarm in progress."""
    for mode in ("away", "stay", "instant"):
        if flags[mode]:
            return mode
    return "disarmed"


def parse_ranges(text: str | None, maximum: int) -> list[int]:
    """Parse '1-10, 15, 20-22' into a sorted list of unique numbers.

    Raises ValueError on invalid syntax or numbers outside 1..maximum.
    """
    if not text or not text.strip():
        return []
    numbers: set[int] = set()
    for part in re.split(r"[,\s;]+", text.strip()):
        if not part:
            continue
        match = re.fullmatch(r"(\d+)(?:-(\d+))?", part)
        if not match:
            raise ValueError(part)
        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) else start
        if start > end or start < 1 or end > maximum:
            raise ValueError(part)
        numbers.update(range(start, end + 1))
    return sorted(numbers)


def build_zone_type_map(zone_types: dict[str, str] | None) -> dict[int, str]:
    """Turn {'porta': '1,4', 'volumetrico': '2-3'} into {1: 'porta', 4: 'porta', ...}."""
    result: dict[int, str] = {}
    for type_key, text in (zone_types or {}).items():
        try:
            for n in parse_ranges(text, MAX_ZONES):
                result.setdefault(n, type_key)
        except ValueError:
            continue
    return result


def format_ranges(numbers: list[int]) -> str:
    """Format a sorted list of numbers as compact ranges ('1-10,15')."""
    if not numbers:
        return ""
    out: list[str] = []
    start = prev = numbers[0]
    for n in numbers[1:]:
        if n == prev + 1:
            prev = n
            continue
        out.append(str(start) if start == prev else f"{start}-{prev}")
        start = prev = n
    out.append(str(start) if start == prev else f"{start}-{prev}")
    return ",".join(out)


def parse_names(text: str | None) -> dict[str, str]:
    """Parse custom names, one per line: 'z1=Ingresso', 'p1=Casa', 'd3=Garage'."""
    names: dict[str, str] = {}
    if not text:
        return names
    for line in text.splitlines():
        match = re.fullmatch(r"\s*([pzdo])\s*(\d+)\s*[=:]\s*(.+?)\s*", line, re.I)
        if match:
            names[f"{match.group(1).lower()}{int(match.group(2))}"] = match.group(3)
    return names


def build_blocks(
    numbers: list[int], gap: int = 8, max_len: int = 100
) -> list[tuple[int, int]]:
    """Group sorted entity numbers into contiguous (first, last) read blocks.

    Small holes (<= gap) are read through to save requests.
    """
    blocks: list[tuple[int, int]] = []
    start: int | None = None
    prev = 0
    for n in sorted(numbers):
        if start is None:
            start = prev = n
        elif n - prev <= gap and n - start + 1 <= max_len:
            prev = n
        else:
            blocks.append((start, prev))
            start = prev = n
    if start is not None:
        blocks.append((start, prev))
    return blocks
