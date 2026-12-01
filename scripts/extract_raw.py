#!/usr/bin/env python3
"""Extracts raw documents and transcripts from raw/ into tmp_extracted/.

- Binary documents (PDF, DOCX, PPTX, etc.) are converted with MarkItDown.
- Text and subtitle files (.txt, .md, .vtt, .srt) are copied with subtitle
  timestamps stripped.
- Small technical support files (.sql, .yaml, .yml, .py) are copied as-is.
- Large raw datasets (e.g., .csv > 1 MB) are skipped and reported.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from markitdown import MarkItDown

BINARY_DOC_EXTS = {".pdf", ".docx", ".pptx", ".doc", ".ppt", ".xlsx", ".xls"}
TEXT_EXTS = {".txt", ".md", ".vtt", ".srt"}
CODE_REF_EXTS = {".sql", ".yaml", ".yml", ".py"}
MAX_TEXT_COPY_BYTES = 2 * 1024 * 1024  # 2 MB

TIMESTAMP_RANGE_RE = re.compile(
    r"^\s*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?\s*-->\s*"
    r"\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?.*$"
)
INLINE_TIMESTAMP_RE = re.compile(
    r"(?:<\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?>|\[\d{1,2}:\d{2}(?::\d{2})?\])"
)
VTT_TAG_RE = re.compile(r"</?(?:c|v|i|b|u|lang)(?:[^>]*)?>")
CUE_INDEX_RE = re.compile(r"^\s*\d+\s*$")


def read_text_with_fallback(path: Path) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return path.read_text(encoding=encoding)
        except UnicodeDecodeError:
            continue
    return path.read_text(encoding="utf-8", errors="replace")


def clean_subtitle_text(text: str, is_subtitle_ext: bool) -> str:
    lines = text.splitlines()
    has_ts_ranges = any(TIMESTAMP_RANGE_RE.match(line) for line in lines)
    if not is_subtitle_ext and not has_ts_ranges:
        return text

    cleaned_lines: list[str] = []
    skip_header_meta = False

    for i, raw_line in enumerate(lines):
        line = raw_line.strip()
        if i == 0 and line.upper().startswith("WEBVTT"):
            skip_header_meta = True
            continue
        if skip_header_meta:
            if line == "":
                skip_header_meta = False
            continue
        if line.startswith(("NOTE", "STYLE", "REGION", "Kind:", "Language:")):
            continue
        if TIMESTAMP_RANGE_RE.match(line):
            continue
        if CUE_INDEX_RE.match(line):
            next_line = lines[i + 1].strip() if i + 1 < len(lines) else ""
            if TIMESTAMP_RANGE_RE.match(next_line):
                continue

        line = INLINE_TIMESTAMP_RE.sub("", line)
        line = VTT_TAG_RE.sub("", line).strip()

        if not line:
            if cleaned_lines and cleaned_lines[-1] != "":
                cleaned_lines.append("")
            continue

        if cleaned_lines and cleaned_lines[-1] == line:
            continue
        cleaned_lines.append(line)

    return "\n".join(cleaned_lines).strip() + "\n"


def process_files(raw_dir: Path, out_dir: Path) -> int:
    md_converter = MarkItDown()
    out_dir.mkdir(parents=True, exist_ok=True)

    converted: list[str] = []
    copied: list[str] = []
    skipped: list[tuple[str, str]] = []
    errors: list[tuple[str, str]] = []

    files = sorted(p for p in raw_dir.rglob("*") if p.is_file())
    if not files:
        print(f"No files found in {raw_dir}")
        return 1

    for src in files:
        rel = src.relative_to(raw_dir)
        ext = src.suffix.lower()

        if ext in BINARY_DOC_EXTS:
            dst = (out_dir / rel).with_suffix(".txt")
            dst.parent.mkdir(parents=True, exist_ok=True)
            try:
                result = md_converter.convert(str(src))
                text = (result.text_content or "").strip()
                if not text:
                    errors.append((str(rel), "Empty text extracted"))
                else:
                    dst.write_text(text + "\n", encoding="utf-8")
                    converted.append(f"{rel} -> {dst.relative_to(out_dir)} ({len(text)} chars)")
            except Exception as exc:
                errors.append((str(rel), f"{type(exc).__name__}: {exc}"))
        elif ext in TEXT_EXTS:
            dst = (out_dir / rel).with_suffix(".txt") if ext in {".vtt", ".srt"} else (out_dir / rel)
            dst.parent.mkdir(parents=True, exist_ok=True)
            try:
                raw_text = read_text_with_fallback(src)
                cleaned = clean_subtitle_text(raw_text, is_subtitle_ext=ext in {".vtt", ".srt"})
                dst.write_text(cleaned, encoding="utf-8")
                copied.append(f"{rel} -> {dst.relative_to(out_dir)} ({len(cleaned)} chars)")
            except Exception as exc:
                errors.append((str(rel), f"{type(exc).__name__}: {exc}"))
        elif ext in CODE_REF_EXTS and src.stat().st_size <= MAX_TEXT_COPY_BYTES:
            dst = out_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            try:
                raw_text = read_text_with_fallback(src)
                dst.write_text(raw_text, encoding="utf-8")
                copied.append(f"{rel} -> {dst.relative_to(out_dir)} ({len(raw_text)} chars)")
            except Exception as exc:
                errors.append((str(rel), f"{type(exc).__name__}: {exc}"))
        else:
            size_mb = src.stat().st_size / (1024 * 1024)
            skipped.append((str(rel), f"unsupported or large data file ({size_mb:.2f} MB)"))

    print(f"\n=== EXTRACTION SUMMARY ===")
    print(f"Converted binary docs : {len(converted)}")
    for item in converted:
        print(f"  [OK] {item}")

    print(f"\nCopied text/code files: {len(copied)}")
    for item in copied:
        print(f"  [CP] {item}")

    if skipped:
        print(f"\nSkipped files         : {len(skipped)}")
        for rel_path, reason in skipped:
            print(f"  [SKIP] {rel_path} ({reason})")

    if errors:
        print(f"\nErrors                : {len(errors)}")
        for rel_path, err in errors:
            print(f"  [ERR] {rel_path}: {err}")
        return 1

    print("\nAll supported files extracted without errors.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract raw documents to tmp_extracted/")
    parser.add_argument("--raw-dir", type=Path, default=Path("raw"), help="Input raw directory")
    parser.add_argument("--out-dir", type=Path, default=Path("tmp_extracted"), help="Output directory")
    args = parser.parse_args()
    return process_files(args.raw_dir, args.out_dir)


if __name__ == "__main__":
    sys.exit(main())
