#!/usr/bin/env python3
"""Calculate standard SUS scores from an anonymised participant CSV.

Usage:
  python docs/testing/score_sus.py docs/testing/sus-participant-data-template.csv \
    --output docs/testing/sus-scores.csv
"""
from __future__ import annotations

import argparse
import csv
import statistics
import sys
from pathlib import Path

QUESTION_COLUMNS = [f"q{i}" for i in range(1, 11)]
REQUIRED_COLUMNS = ["participant_code", "first_time_user", "consent", *QUESTION_COLUMNS]


def score_sus(values: list[int]) -> float:
    if len(values) != 10 or any(value < 1 or value > 5 for value in values):
        raise ValueError("SUS requires exactly ten integer answers, each between 1 and 5.")
    contributions = [
        value - 1 if index % 2 == 0 else 5 - value
        for index, value in enumerate(values)
    ]
    return sum(contributions) * 2.5


def normalise_yes_no(value: str) -> str:
    return (value or "").strip().lower()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_csv", type=Path, help="Anonymised participant data CSV")
    parser.add_argument("--output", type=Path, default=None, help="Optional output CSV for participant scores")
    args = parser.parse_args()

    if not args.input_csv.is_file():
        print(f"ERROR: input file not found: {args.input_csv}", file=sys.stderr)
        return 2

    try:
        with args.input_csv.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            headers = reader.fieldnames or []
            missing = [column for column in REQUIRED_COLUMNS if column not in headers]
            if missing:
                print("ERROR: missing CSV columns: " + ", ".join(missing), file=sys.stderr)
                return 2

            seen: set[str] = set()
            results: list[tuple[str, float]] = []
            skipped: list[str] = []
            for line_number, row in enumerate(reader, start=2):
                participant = (row.get("participant_code") or "").strip()
                if not participant:
                    # Ignore wholly empty template rows.
                    if not any((value or "").strip() for value in row.values()):
                        continue
                    skipped.append(f"line {line_number}: missing participant_code")
                    continue
                if participant in seen:
                    print(f"ERROR: duplicate participant_code {participant!r} on line {line_number}", file=sys.stderr)
                    return 2
                seen.add(participant)

                if normalise_yes_no(row.get("consent", "")) != "yes":
                    skipped.append(f"{participant}: consent not recorded as Yes")
                    continue
                if normalise_yes_no(row.get("first_time_user", "")) != "yes":
                    skipped.append(f"{participant}: first_time_user not recorded as Yes")
                    continue

                raw_answers = [(row.get(column) or "").strip() for column in QUESTION_COLUMNS]
                if any(not value for value in raw_answers):
                    skipped.append(f"{participant}: one or more SUS answers are missing")
                    continue
                try:
                    answers = [int(value) for value in raw_answers]
                except ValueError:
                    print(f"ERROR: {participant}: SUS answers must be whole numbers 1–5", file=sys.stderr)
                    return 2
                if any(value < 1 or value > 5 for value in answers):
                    print(f"ERROR: {participant}: SUS answers must be between 1 and 5", file=sys.stderr)
                    return 2

                results.append((participant, score_sus(answers)))

    except OSError as exc:
        print(f"ERROR: cannot read {args.input_csv}: {exc}", file=sys.stderr)
        return 2

    for message in skipped:
        print("SKIPPED:", message)

    if args.output:
        try:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            with args.output.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.writer(handle)
                writer.writerow(["participant_code", "sus_score"])
                writer.writerows((participant, f"{score:.1f}") for participant, score in results)
        except OSError as exc:
            print(f"ERROR: cannot write {args.output}: {exc}", file=sys.stderr)
            return 2

    print(f"Complete, eligible SUS responses: {len(results)}")
    if len(results) < 5:
        print("WARNING: S5-32 requires at least five complete first-time participants.")
    if results:
        scores = [score for _, score in results]
        print("Participant scores:")
        for participant, score in results:
            print(f"  {participant}: {score:.1f}")
        print(f"Mean: {statistics.mean(scores):.2f}")
        print(f"Median: {statistics.median(scores):.2f}")
        print(f"Minimum: {min(scores):.1f}")
        print(f"Maximum: {max(scores):.1f}")
        print(f"Range: {min(scores):.1f}–{max(scores):.1f}")
    else:
        print("No SUS score has been calculated. Collect real, consented participant responses first.")
    if args.output:
        print(f"Score file: {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
