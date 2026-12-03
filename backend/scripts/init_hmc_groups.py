"""Create the canonical HMC groups and wing-floor mappings (FINAL, Nov 2026).

Each canonical wing pair (app/services/hmc_pairs.py) gets one HMC group on every
floor level that both wings have in the hostel CSV. With the unchanged
backend/app/scripts/data/dau_hostels.csv that is 23 groups and 46 mappings:

    OHM  A-B, C-D, E-F, G-H  x  Ground, Floor 1, Floor 2
    NHM  L-R, M-P            x  Ground, Floor 1, Floor 2, Floor 3
    HFW  J-K                 x  Ground, Floor 1, Floor 2

Safety rules
- Default is a dry run: it prints the plan and every conflict and changes nothing.
- --apply commits one transaction, and only when there are no conflicts.
- It never creates, renames or deactivates hostels, wings or floors. Load those
  first with scripts/import_hostel_structure.py.
- It never overwrites or deletes an existing group or mapping. A floor already
  mapped to another group, a group name used for another floor level, or an
  inactive or wrongly paired existing group is reported as a conflict for an
  administrator to resolve by hand.
- It never touches student residences: no residence is created, changed or
  marked verified. Students still declare their residence and Hostel staff
  verify it.
- Running it again after a successful apply changes nothing (idempotent).

Usage (from backend/, with DATABASE_URL pointing at the target database):
    python scripts/init_hmc_groups.py                 # dry run
    python scripts/init_hmc_groups.py --apply         # create what is missing
"""
from __future__ import annotations

import argparse
import csv
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy.orm import Session  # noqa: E402

from app.db.session import SessionLocal  # noqa: E402
from app.models.hmc_group import HMCGroup, HMCGroupFloor  # noqa: E402
from app.models.hostel import Hostel  # noqa: E402
from app.models.hostel_floor import HostelFloor  # noqa: E402
from app.models.hostel_wing import HostelWing  # noqa: E402
from app.services.hmc_pairs import CANONICAL_WING_PAIRS, canonical_pair_for  # noqa: E402

DEFAULT_CSV = BACKEND_DIR / "app" / "scripts" / "data" / "dau_hostels.csv"


@dataclass(frozen=True)
class PlannedGroup:
    hostel_code: str
    hostel_name: str
    floor_code: str
    floor_name: str
    wing_codes: tuple[str, str]
    wing_letters: tuple[str, str]

    @property
    def name(self) -> str:
        return f"{self.hostel_name} {self.floor_name} HMC Wings {self.wing_letters[0]}-{self.wing_letters[1]}"


@dataclass
class Report:
    planned: list[PlannedGroup] = field(default_factory=list)
    groups_to_create: list[str] = field(default_factory=list)
    mappings_to_create: list[str] = field(default_factory=list)
    already_correct_groups: int = 0
    already_correct_mappings: int = 0
    conflicts: list[str] = field(default_factory=list)


def _clean(value: str | None) -> str:
    return " ".join((value or "").split())


def plan_from_csv(path: Path) -> tuple[list[PlannedGroup], list[str]]:
    """Expected groups from the CSV plus problems with the CSV itself."""
    problems: list[str] = []
    with path.open("r", newline="", encoding="utf-8-sig") as stream:
        rows = [{k: _clean(v) for k, v in row.items()} for row in csv.DictReader(stream)]
    floors_by_wing: dict[tuple[str, str], dict[str, str]] = defaultdict(dict)
    hostel_names: dict[str, str] = {}
    wing_names: dict[tuple[str, str], str] = {}
    for row in rows:
        h, w, f = row["hostel_code"].upper(), row["wing_code"].upper(), row["floor_code"].upper()
        hostel_names[h] = row["hostel_name"]
        wing_names[(h, w)] = row["wing_name"]
        floors_by_wing[(h, w)][f] = row["floor_name"]
        if canonical_pair_for(h, w) is None:
            problems.append(f"CSV wing {h}/{w} is not in any canonical wing pair")
    planned: list[PlannedGroup] = []
    for hostel_code, pairs in CANONICAL_WING_PAIRS.items():
        for a, b in pairs:
            fa, fb = floors_by_wing.get((hostel_code, a)), floors_by_wing.get((hostel_code, b))
            if not fa or not fb:
                problems.append(f"Canonical pair {hostel_code} {a}/{b} is missing from the CSV")
                continue
            if set(fa) != set(fb):
                problems.append(
                    f"Pair {hostel_code} {a}/{b} has different floor levels in the CSV: {sorted(fa)} vs {sorted(fb)}"
                )
            for floor_code in sorted(set(fa) & set(fb), key=lambda c: (c != "G", c)):
                letters = tuple(wing_names[(hostel_code, w)].split()[-1] for w in (a, b))
                planned.append(PlannedGroup(hostel_code, hostel_names[hostel_code], floor_code, fa[floor_code], (a, b), letters))  # type: ignore[arg-type]
    return planned, problems


def _canonical_floor(db: Session, hostel_code: str, wing_code: str, floor_code: str):
    return (
        db.query(HostelFloor)
        .join(HostelWing, HostelWing.id == HostelFloor.wing_id)
        .join(Hostel, Hostel.id == HostelWing.hostel_id)
        .filter(Hostel.code == hostel_code, HostelWing.code == wing_code, HostelFloor.code == floor_code)
        .all()
    )


def analyse(db: Session, csv_path: Path = DEFAULT_CSV) -> Report:
    report = Report()
    planned, problems = plan_from_csv(csv_path)
    report.planned = planned
    report.conflicts.extend(problems)
    for plan in planned:
        floors = []
        for wing_code in plan.wing_codes:
            found = _canonical_floor(db, plan.hostel_code, wing_code, plan.floor_code)
            if len(found) != 1:
                report.conflicts.append(
                    f"{plan.name}: canonical floor {plan.hostel_code}/{wing_code}/{plan.floor_code} "
                    f"{'is missing' if not found else 'is ambiguous'} (run import_hostel_structure.py first)"
                )
                continue
            floor = found[0]
            if not (floor.is_active and floor.wing.is_active and floor.wing.hostel.is_active):
                report.conflicts.append(f"{plan.name}: floor {plan.hostel_code}/{wing_code}/{plan.floor_code} is inactive")
            floors.append(floor)
        if len(floors) != 2:
            continue
        hostel_id = floors[0].wing.hostel_id
        group = db.query(HMCGroup).filter(HMCGroup.name == plan.name).first()
        if group is not None:
            if group.hostel_id != hostel_id or group.floor_code != plan.floor_code:
                report.conflicts.append(f"Group name {plan.name!r} already exists for another hostel or floor level")
                continue
            if not group.is_active:
                report.conflicts.append(f"Group {plan.name!r} exists but is inactive")
            extra = (
                db.query(HMCGroupFloor)
                .filter(HMCGroupFloor.hmc_group_id == group.id, ~HMCGroupFloor.floor_id.in_([f.id for f in floors]))
                .count()
            )
            if extra:
                report.conflicts.append(f"Group {plan.name!r} also maps {extra} floor(s) outside its wing pair")
        for floor in floors:
            mapping = db.query(HMCGroupFloor).filter(HMCGroupFloor.floor_id == floor.id).first()
            label = f"{plan.hostel_code}/{floor.wing.code}/{plan.floor_code}"
            if mapping is None:
                report.mappings_to_create.append(f"{label} -> {plan.name}")
            elif group is not None and mapping.hmc_group_id == group.id:
                report.already_correct_mappings += 1
            else:
                other = db.get(HMCGroup, mapping.hmc_group_id)
                report.conflicts.append(
                    f"Floor {label} is already mapped to {other.name if other else mapping.hmc_group_id!r}, "
                    f"not {plan.name!r}; not overwritten"
                )
        if group is None:
            report.groups_to_create.append(plan.name)
        else:
            report.already_correct_groups += 1
    return report


def apply(db: Session, report: Report) -> tuple[int, int]:
    """Create the missing groups and mappings. Caller commits. Refuses when there are conflicts."""
    if report.conflicts:
        raise RuntimeError("Refusing to apply: resolve the reported conflicts first.")
    created_groups = created_mappings = 0
    for plan in report.planned:
        floors = [_canonical_floor(db, plan.hostel_code, w, plan.floor_code)[0] for w in plan.wing_codes]
        group = db.query(HMCGroup).filter(HMCGroup.name == plan.name).first()
        if group is None:
            group = HMCGroup(name=plan.name, hostel_id=floors[0].wing.hostel_id, floor_code=plan.floor_code, is_active=True)
            db.add(group)
            db.flush()
            created_groups += 1
        for floor in floors:
            if db.query(HMCGroupFloor).filter(HMCGroupFloor.floor_id == floor.id).first() is None:
                db.add(HMCGroupFloor(hmc_group_id=group.id, floor_id=floor.id))
                db.flush()
                created_mappings += 1
    return created_groups, created_mappings


def print_report(report: Report) -> None:
    print(f"Planned from CSV: {len(report.planned)} groups, {2 * len(report.planned)} wing-floor mappings")
    print(f"Already correct:  {report.already_correct_groups} groups, {report.already_correct_mappings} mappings")
    print(f"To create:        {len(report.groups_to_create)} groups, {len(report.mappings_to_create)} mappings")
    for line in report.groups_to_create:
        print(f"  + group   {line}")
    for line in report.mappings_to_create:
        print(f"  + mapping {line}")
    print(f"Conflicts:        {len(report.conflicts)}")
    for line in report.conflicts:
        print(f"  ! {line}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV, help="Hostel CSV (default: the canonical dau_hostels.csv)")
    parser.add_argument("--apply", action="store_true", help="Commit; default is a dry run")
    args = parser.parse_args(argv)
    db = SessionLocal()
    try:
        report = analyse(db, args.csv)
        print_report(report)
        if report.conflicts:
            print("\nConflicts found: nothing was changed. Resolve them by hand and run the dry run again.")
            return 2
        if not args.apply:
            print("\nDry run only: nothing was changed. Re-run with --apply to create the missing rows.")
            return 0
        groups, mappings = apply(db, report)
        db.commit()
        print(f"\nApplied: created {groups} groups and {mappings} mappings. Student residences were not touched.")
        return 0
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
