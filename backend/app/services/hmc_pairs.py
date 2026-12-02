"""Canonical HMC wing pairs (FINAL Nov 2026).

Each pair of wings forms one HMC group on every floor level that both wings
have in backend/app/scripts/data/dau_hostels.csv:

    OHM  A-B, C-D, E-F, G-H   (Ground, Floor 1, Floor 2)          -> 12 groups
    NHM  L-R, M-P             (Ground, Floor 1, Floor 2, Floor 3) ->  8 groups
    HFW  J-K                  (Ground, Floor 1, Floor 2)          ->  3 groups

23 groups and 46 wing-floor mappings in total. Codes are the canonical
``hostels.code`` and ``hostel_wings.code`` values.
"""
from __future__ import annotations

CANONICAL_WING_PAIRS: dict[str, tuple[tuple[str, str], ...]] = {
    "OHM": (("OHM-A", "OHM-B"), ("OHM-C", "OHM-D"), ("OHM-E", "OHM-F"), ("OHM-G", "OHM-H")),
    "NHM": (("NHM-L", "NHM-R"), ("NHM-M", "NHM-P")),
    "HFW": (("HFW-J", "HFW-K"),),
}


def canonical_pair_for(hostel_code: str, wing_code: str) -> tuple[str, str] | None:
    for pair in CANONICAL_WING_PAIRS.get(hostel_code.upper(), ()):
        if wing_code.upper() in pair:
            return pair
    return None


def is_canonical_pair(hostel_code: str, wing_codes: set[str]) -> bool | None:
    """True/False for a hostel with canonical pairs; None if the hostel has no canonical pairing."""
    pairs = CANONICAL_WING_PAIRS.get(hostel_code.upper())
    if pairs is None:
        return None
    return {c.upper() for c in wing_codes} in [set(p) for p in pairs]


def wing_letter(wing_name: str, wing_code: str) -> str:
    """'Wing A' / 'OHM-A' -> 'A' (for labels such as 'Wings A-B')."""
    last = (wing_name or "").split()[-1] if wing_name else ""
    return last if last else wing_code.split("-")[-1]
