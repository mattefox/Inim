"""Fault / status flags of the panel (registers 5100, 5102, 5104).

Bit positions were read from the rotated table of the Modbus PRIME v3.00
guide: the leftmost column is bit 15 and the rightmost is bit 0.

Each tuple is (key, word, bit, label, is_problem). `word` is 0/1/2 for
registers 5100/5102/5104. Entries with is_problem=False are informational
flags (not counted in the "faults present" total).
"""

from __future__ import annotations

FAULTS: list[tuple[str, int, int, str, bool]] = [
    # --- 5100 ---
    ("internet_fault", 0, 15, "Guasto connessione Internet", True),
    ("losstamp_ongoing", 0, 14, "Losstamp in corso", True),
    ("wls_keypad_fault", 0, 13, "Guasto tastiera wireless", True),
    ("power_supply_fault", 0, 12, "Guasto alimentatore", True),
    ("sounder_faults", 0, 11, "Guasto sirene", True),
    ("zone_faults", 0, 10, "Guasto zone", True),
    ("detector_dusty", 0, 9, "Rivelatore sporco", True),
    ("nexus_fault", 0, 8, "Guasto Nexus", True),
    ("wls_zone_loss", 0, 7, "Perdita zona wireless", True),
    ("low_battery_wls", 0, 6, "Batteria dispositivo wireless scarica", True),
    ("jamming", 0, 5, "Jamming", True),
    ("tel_line_down", 0, 4, "Linea telefonica assente", True),
    ("mains_failure", 0, 3, "Mancanza rete 230V", True),
    ("low_battery", 0, 2, "Batteria scarica", True),
    # --- 5102 ---
    ("overcurrent_bus", 1, 15, "Sovracorrente BUS", True),
    ("overcurrent_a3", 1, 14, "Sovracorrente A3", True),
    ("overcurrent_a2", 1, 13, "Sovracorrente A2", True),
    ("overcurrent_a1", 1, 12, "Sovracorrente A1", True),
    ("short_bus", 1, 11, "Cortocircuito BUS", True),
    ("short_a3", 1, 10, "Cortocircuito A3", True),
    ("short_a2", 1, 9, "Cortocircuito A2", True),
    ("short_a1", 1, 8, "Cortocircuito A1", True),
    ("undervoltage_bus", 1, 7, "Sottotensione BUS", True),
    ("undervoltage_a3", 1, 6, "Sottotensione A3", True),
    ("undervoltage_a2", 1, 5, "Sottotensione A2", True),
    ("undervoltage_a1", 1, 4, "Sottotensione A1", True),
    ("overvoltage_bus", 1, 3, "Sovratensione BUS", True),
    ("overvoltage_a3", 1, 2, "Sovratensione A3", True),
    ("overvoltage_a2", 1, 1, "Sovratensione A2", True),
    ("overvoltage_a1", 1, 0, "Sovratensione A1", True),
    # --- 5104 ---
    ("heart_fault", 2, 11, "Heart fault", True),
    ("ps_overtemp", 2, 10, "Sovratemperatura alimentatore", True),
    ("ps_overload", 2, 9, "Sovraccarico alimentatore", True),
    ("batt_disconnected", 2, 8, "Batteria scollegata", True),
    ("battery_short", 2, 7, "Batteria in cortocircuito", True),
    ("batt_resist_fault", 2, 6, "Resistenza batteria anomala", True),
    ("smartlogos_presence", 2, 5, "Scheda vocale SmartLogos presente", False),
    ("programming_status", 2, 4, "Programmazione in corso", False),
    ("maintenance", 2, 3, "Manutenzione in corso", False),
    ("internet_connection", 2, 2, "Connessione Internet attiva", False),
    ("panel_tamper", 2, 1, "Manomissione centrale", True),
    ("panel_snatch", 2, 0, "Strappo centrale", True),
]

# Thematic groups shown by the card: key -> (label, [fault keys]).
FAULT_GROUPS: dict[str, tuple[str, list[str]]] = {
    "power": ("Alimentazione e rete", ["mains_failure", "power_supply_fault", "ps_overtemp", "ps_overload"]),
    "battery": ("Batteria", ["low_battery", "batt_disconnected", "battery_short", "batt_resist_fault"]),
    "aux": (
        "Uscite di alimentazione e BUS",
        [f"{kind}_{unit}" for kind in ("overcurrent", "short", "undervoltage", "overvoltage") for unit in ("bus", "a3", "a2", "a1")],
    ),
    "comms": ("Comunicazioni", ["internet_fault", "tel_line_down", "nexus_fault", "jamming"]),
    "wireless": (
        "Wireless e periferiche",
        ["wls_keypad_fault", "wls_zone_loss", "low_battery_wls", "losstamp_ongoing", "detector_dusty", "sounder_faults", "zone_faults", "heart_fault"],
    ),
    "panel": ("Centrale", ["panel_tamper", "panel_snatch"]),
}
FAULT_GROUP_OF: dict[str, str] = {k: g for g, (_, keys) in FAULT_GROUPS.items() for k in keys}

INFO_KEYS: list[str] = ["smartlogos_presence", "programming_status", "maintenance", "internet_connection"]

FAULT_KEYS: list[str] = [f[0] for f in FAULTS]
FAULT_BY_KEY: dict[str, tuple[str, int, int, str, bool]] = {f[0]: f for f in FAULTS}


def fault_flag(words: dict[int, int], key: str) -> bool | None:
    """Return the bit for `key` or None if the words were not read."""
    _, word, bit, _, _ = FAULT_BY_KEY[key]
    raw = words.get(word)
    return None if raw is None else bool((raw >> bit) & 1)


def active_problems(words: dict[int, int]) -> list[str]:
    """Labels of the active faults (informational flags excluded)."""
    return [
        label
        for key, word, bit, label, problem in FAULTS
        if problem and words.get(word) is not None and (words[word] >> bit) & 1
    ]
