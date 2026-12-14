"""Constants for the INIM Prime integration."""

from __future__ import annotations

DOMAIN = "inim_prime"

CONF_SLAVE = "slave"
CONF_PARTITIONS = "partitions"
CONF_ZONES = "zones"
CONF_ZONES_D = "zones_d"
CONF_NAMES = "names"
CONF_SCAN_INTERVAL = "scan_interval"
CONF_ADDRESS_OFFSET = "address_offset"
CONF_DISCOVER = "discover"
CONF_FAULTS = "faults"
CONF_FAULTS_ALL = "faults_all"
CONF_COMMANDS = "enable_commands"

DEFAULT_PORT = 502
DEFAULT_SLAVE = 1
DEFAULT_SCAN_INTERVAL = 5
DEFAULT_ADDRESS_OFFSET = 0

# Limits and addresses taken from the Modbus PRIME v5.00 guide
# (v3.00 used 1005 zones/outputs and different bases for D zones, outputs,
# special outputs, faults and the output/special/D-zone coils)
MAX_PARTITIONS = 30
MAX_ZONES = 1505

# First register (documented address) of each read block
ADDR_PARTITION = 1  # Partition status, 1..30
ADDR_ZONE = 150  # Zone status T1..T1505 -> 150..1654
ADDR_ZONE_D = 1700  # Zone status T1D..T1505D -> 1700..3204

ADDR_FAULTS = 5100  # Faults words at 5100, 5102, 5104

CONF_ZONE_TYPES = "zone_types"
# Sensor type of each zone (not available over Modbus: assigned by the user).
# The keys are also used by the Lovelace card to pick the icon.
ZONE_TYPES = {
    "volumetrico": "Volumetrico (movimento)",
    "finestra": "Contatto finestra",
    "porta": "Contatto porta",
    "garage": "Portone / basculante garage",
    "esterno": "Barriera / sensore esterno",
    "fumo": "Rivelatore di fumo",
    "gas": "Rivelatore di gas",
    "allagamento": "Allagamento",
    "vibrazione": "Vibrazione / rottura vetro",
    "panico": "Panico / emergenza",
    "tecnico": "Tecnico / altro",
}

CONF_OUTPUTS = "outputs"
CONF_SPECIAL_OUTPUTS = "special_outputs"
MAX_OUTPUTS = 1505
# Output status: T1..T1505 -> 3300..4804 (bit 8 = No conf, low byte = ON/OFF/VALUE)
ADDR_OUTPUT = 3300
OUTPUT_NOCONF_BIT = 8
# Special outputs status word: bit0 RELAY, bit1 OC1, bit2 OC2, bit3 AUX1, bit4 AUX2
ADDR_SPECIAL_STATUS = 4900
# Output commands (write single coil): T1..T1505 -> 14000..15504
COIL_OUTPUT = 14000
# RELAY, OC1, OC2, AUX1, AUX2 -> 15505..15509 (same order as the status bits)
COIL_SPECIAL = 15505
SPECIAL_OUTPUTS = {
    "relay": (0, "RELAY"),
    "oc1": (1, "OC1"),
    "oc2": (2, "OC2"),
    "aux1": (3, "AUX1"),
    "aux2": (4, "AUX2"),
}

# Write single coil base addresses (documented addresses)
COIL_ZONE = 10000  # T1..T1505 -> 10000..11504 (ON = bypass, OFF = unbypass)
COIL_ZONE_D = 11600  # T1D..T1505D -> 11600..13104

# Write single register: partition arming mode, Partition 1..30 -> 20000..20029
ADDR_PARTITION_MODE = 20000
PARTITION_MODE_VALUES = {
    "away": 1,
    "stay": 2,
    "instant": 3,
    "disarm": 4,
    "reset": 5,
}

# Bit positions inside the 16-bit status registers
PARTITION_BITS = {
    "alarm": 0,
    "tamper": 1,
    "ready": 2,
    "alarm_memory": 3,
    "tamper_memory": 4,
    "away": 5,
    "stay": 6,
    "instant": 7,
    "disarmed": 8,
    "no_conf": 9,
}
ZONE_BITS = {
    "alarm": 0,
    "tamper": 1,
    "ready": 2,
    "alarm_memory": 3,
    "tamper_memory": 4,
    "bypassed": 5,
    "no_conf": 6,
}

ZONE_STATES = [
    "ready",
    "not_ready",
    "bypassed",
    "alarm",
    "tamper",
    "alarm_memory",
    "tamper_memory",
    "not_configured",
]
PARTITION_STATES = [
    "disarmed",
    "away",
    "stay",
    "instant",
    "alarm",
    "not_configured",
]

# Frontend card
URL_BASE = "/inim_prime_static"
CARD_FILE = "inim-prime-card.js"
CARD_VERSION = "1.1.0"
