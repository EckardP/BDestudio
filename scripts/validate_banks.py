#!/usr/bin/env python3
"""Validates data/manifest.json and all quiz bank JSON files in data/."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def is_non_empty_str(val: object) -> bool:
    return isinstance(val, str) and bool(val.strip())


def validate_manifest(data_dir: Path, root_dir: Path) -> tuple[list[dict], list[str]]:
    errors: list[str] = []
    manifest_path = data_dir / "manifest.json"
    if not manifest_path.is_file():
        return [], [f"Missing manifest file: {manifest_path}"]

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [], [f"Invalid JSON in {manifest_path}: {exc}"]

    if not isinstance(manifest, list) or not manifest:
        return [], [f"{manifest_path} must be a non-empty JSON array."]

    seen_ids: set[str] = set()
    seen_files: set[str] = set()

    for idx, entry in enumerate(manifest):
        prefix = f"manifest.json[{idx}]"
        if not isinstance(entry, dict):
            errors.append(f"{prefix}: entry must be an object.")
            continue

        for field in ("id", "title", "subtitle", "file"):
            if not is_non_empty_str(entry.get(field)):
                errors.append(f"{prefix}: missing or empty required field '{field}'.")

        entry_id = entry.get("id")
        if isinstance(entry_id, str):
            if entry_id in seen_ids:
                errors.append(f"{prefix}: duplicate manifest id '{entry_id}'.")
            seen_ids.add(entry_id)

        entry_file = entry.get("file")
        if isinstance(entry_file, str):
            norm_file = entry_file.replace("\\", "/")
            if norm_file in seen_files:
                errors.append(f"{prefix}: duplicate file reference '{entry_file}'.")
            seen_files.add(norm_file)
            resolved = (root_dir / norm_file).resolve()
            if not resolved.is_file():
                errors.append(f"{prefix}: referenced file does not exist: {entry_file}")

    return manifest, errors


def validate_bank(
    bank_path: Path,
    root_dir: Path,
    expected_id: str | None,
) -> tuple[list[str], list[str], int, dict[int, int]]:
    errors: list[str] = []
    warnings: list[str] = []
    group_counts: dict[int, int] = {}
    rel = bank_path.relative_to(root_dir).as_posix()

    try:
        data = json.loads(bank_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"{rel}: invalid JSON ({exc})"], warnings, 0, group_counts

    if not isinstance(data, dict):
        return [f"{rel}: root must be a JSON object."], warnings, 0, group_counts

    for field in ("id", "title", "subtitle"):
        if not is_non_empty_str(data.get(field)):
            errors.append(f"{rel}: missing or empty top-level field '{field}'.")

    if expected_id and data.get("id") != expected_id:
        errors.append(
            f"{rel}: bank id '{data.get('id')}' does not match manifest id '{expected_id}'."
        )

    sources = data.get("sources")
    if sources is not None:
        if not isinstance(sources, list) or not sources or not all(is_non_empty_str(s) for s in sources):
            errors.append(f"{rel}: 'sources' must be a non-empty list of non-empty strings.")
    elif not is_non_empty_str(data.get("sources_note")):
        errors.append(f"{rel}: missing 'sources' list.")

    groups = data.get("groups")
    if not isinstance(groups, list) or not groups or not all(is_non_empty_str(g) for g in groups):
        errors.append(f"{rel}: 'groups' must be a non-empty list of non-empty strings.")
        num_groups = 0
    else:
        num_groups = len(groups)
        for g_idx in range(num_groups):
            group_counts[g_idx] = 0

    questions = data.get("questions")
    if not isinstance(questions, list) or not questions:
        errors.append(f"{rel}: 'questions' must be a non-empty list.")
        return errors, warnings, 0, group_counts

    seen_qids: set[int | str] = set()

    for idx, q in enumerate(questions):
        qprefix = f"{rel} -> questions[{idx}]"
        if not isinstance(q, dict):
            errors.append(f"{qprefix}: must be an object.")
            continue

        qid = q.get("id")
        if isinstance(qid, bool) or not (isinstance(qid, int) or is_non_empty_str(qid)):
            errors.append(f"{qprefix}: 'id' must be an integer or non-empty string.")
        else:
            if qid in seen_qids:
                errors.append(f"{qprefix}: duplicate question id '{qid}'.")
            seen_qids.add(qid)
            qprefix = f"{rel} -> question id={qid}"

        group = q.get("group")
        if isinstance(group, bool) or not isinstance(group, int):
            errors.append(f"{qprefix}: 'group' must be an integer index.")
        elif num_groups and not (0 <= group < num_groups):
            errors.append(
                f"{qprefix}: 'group' index {group} out of range (0..{num_groups - 1})."
            )
        elif num_groups:
            group_counts[group] += 1

        for field in ("topic", "q", "why_correct", "key_clue", "source"):
            if not is_non_empty_str(q.get(field)):
                errors.append(f"{qprefix}: missing or empty required field '{field}'.")

        options = q.get("options")
        if (
            not isinstance(options, list)
            or len(options) < 2
            or not all(is_non_empty_str(opt) for opt in options)
        ):
            errors.append(f"{qprefix}: 'options' must be a list of at least 2 non-empty strings.")
            num_options = 0
        else:
            num_options = len(options)
            norm_opts = [opt.strip().lower() for opt in options]
            if len(set(norm_opts)) != len(norm_opts):
                errors.append(f"{qprefix}: duplicate option texts detected.")

        answer = q.get("answer")
        valid_answer = False
        if isinstance(answer, bool) or not isinstance(answer, int):
            errors.append(f"{qprefix}: 'answer' must be an integer index.")
        elif num_options and not (0 <= answer < num_options):
            errors.append(
                f"{qprefix}: 'answer' index {answer} out of range (0..{num_options - 1})."
            )
        else:
            valid_answer = True

        option_feedback = q.get("option_feedback")
        distractors = q.get("distractors")

        if option_feedback is not None:
            if (
                not isinstance(option_feedback, list)
                or (num_options and len(option_feedback) != num_options)
                or not all(is_non_empty_str(fb) for fb in option_feedback)
            ):
                errors.append(
                    f"{qprefix}: 'option_feedback' must be a list of {num_options} non-empty strings matching 'options'."
                )
        elif isinstance(distractors, dict):
            if num_options and valid_answer:
                expected_keys = {str(i) for i in range(num_options) if i != answer}
                actual_keys = set(distractors.keys())
                missing_keys = sorted(expected_keys - actual_keys)
                extra_keys = sorted(actual_keys - expected_keys)
                if missing_keys:
                    errors.append(
                        f"{qprefix}: missing distractor explanation(s) for option index(es): {', '.join(missing_keys)}."
                    )
                if extra_keys:
                    errors.append(
                        f"{qprefix}: unexpected distractor key(s): {', '.join(extra_keys)}."
                    )
                for k in sorted(expected_keys & actual_keys):
                    if not is_non_empty_str(distractors[k]):
                        errors.append(f"{qprefix}: distractor '{k}' must be a non-empty string.")
        else:
            errors.append(
                f"{qprefix}: must include 'option_feedback' (list of {num_options} strings)."
            )

    return errors, warnings, len(questions), group_counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate quiz banks in data/")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path("data"),
        help="Directory containing manifest.json and banks",
    )
    args = parser.parse_args()

    root_dir = Path.cwd()
    data_dir = (root_dir / args.data_dir).resolve()

    all_errors: list[str] = []
    all_warnings: list[str] = []

    manifest, manifest_errors = validate_manifest(data_dir, root_dir)
    all_errors.extend(manifest_errors)

    manifest_by_path: dict[Path, str] = {}
    for entry in manifest:
        if isinstance(entry, dict) and is_non_empty_str(entry.get("file")) and is_non_empty_str(entry.get("id")):
            manifest_by_path[(root_dir / entry["file"]).resolve()] = entry["id"]

    bank_files = sorted(p for p in data_dir.glob("*.json") if p.name != "manifest.json")
    if not bank_files:
        all_errors.append(f"No quiz bank JSON files found in {data_dir}")

    total_questions = 0
    for bank_path in bank_files:
        resolved = bank_path.resolve()
        expected_id = manifest_by_path.get(resolved)
        if expected_id is None:
            all_warnings.append(
                f"{bank_path.relative_to(root_dir).as_posix()}: not listed in data/manifest.json"
            )

        errors, warnings, q_count, g_counts = validate_bank(bank_path, root_dir, expected_id)
        all_errors.extend(errors)
        all_warnings.extend(warnings)
        total_questions += q_count
        status = "OK" if not errors else "FAIL"
        dist_str = ", ".join(f"g{k}={v}" for k, v in sorted(g_counts.items()))
        print(f"  [{status}] {bank_path.relative_to(root_dir).as_posix()} ({q_count} questions; {dist_str})")

    if all_warnings:
        print("\nWarnings:")
        for w in all_warnings:
            print(f"  [WARN] {w}")

    if all_errors:
        print(f"\nValidation FAILED with {len(all_errors)} error(s):")
        for err in all_errors:
            print(f"  [ERR] {err}")
        return 1

    print(f"\nValidation PASSED: {len(bank_files)} bank(s), {total_questions} question(s) verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
