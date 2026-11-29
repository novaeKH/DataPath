"""Apply DataPath's DS interview selection to the upstream AlgoPath catalogue."""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
EDITORIAL = ROOT / "content" / "practice"
ASSETS = ROOT / "frontend" / "public" / "practice-data"


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def curate_algopath(upstream: list[dict[str, Any]]) -> dict[str, Any]:
    groups = read_json(EDITORIAL / "algopath-patterns.json")
    authored = read_json(EDITORIAL / "algopath-ds-tasks.json")
    solutions = read_json(EDITORIAL / "algopath-solutions.json")
    # The input snapshot can already contain DataPath tasks. Prefer their current editorial versions.
    by_slug = {problem["slug"]: problem for problem in [*upstream, *authored]}
    problems = []
    for group in groups:
        for selection in group["tasks"]:
            slug = selection["slug"]
            if slug not in by_slug:
                raise ValueError(f"Unknown AlgoPath slug in {group['id']}: {slug}")
            problem = by_slug[slug].copy()
            # Remove exported fields before applying the current solution source.
            problem.pop("solution_title", None)
            problem.pop("alternative_solutions", None)
            problems.append(
                {
                    **problem,
                    **selection,
                    **solutions.get(slug, {}),
                    "topic": group["title"],
                    "pattern_guide_slug": group["id"],
                }
            )
    published = {problem["slug"] for problem in problems}
    if unpublished := solutions.keys() - published:
        raise ValueError(f"Solution variants for unpublished tasks: {sorted(unpublished)}")
    if len(published) != len(problems):
        raise ValueError("Each AlgoPath problem must appear in exactly one pattern")
    for problem in problems:
        problem["related_problem_slugs"] = [
            slug for slug in problem.get("related_problem_slugs", []) if slug in published
        ]
    return {
        "format": "datapath-algopath",
        "version": "2.0",
        "source": "AlgoPath + DataPath DS",
        "groups": [{key: group[key] for key in ("id", "title", "description")} for group in groups],
        "problems": problems,
    }


def catalogue_summary(catalogue: dict[str, Any]) -> dict[str, Any]:
    problems = catalogue["problems"]
    return {
        "problems": len(problems),
        "topics": len(catalogue["groups"]),
        "priorities": dict(
            Counter(problem.get("interview_priority", "important") for problem in problems)
        ),
    }


def refresh_snapshot() -> None:
    snapshot = ASSETS / "algopath.json"
    catalogue = curate_algopath(read_json(snapshot)["problems"])
    data = json.dumps(catalogue, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    manifest_path = ASSETS / "manifest.json"
    manifest = read_json(manifest_path)
    manifest["algorithms"] = catalogue_summary(catalogue)
    manifest["assets"][snapshot.name] = {
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
    }
    snapshot.write_bytes(data)
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    refresh_snapshot()
