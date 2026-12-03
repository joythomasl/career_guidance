"""Live editor adapter for the isolated verification service."""
from __future__ import annotations

import os
import re
from typing import Any, Literal

import httpx

CONCEPTUAL = {"os", "operating systems", "dbms", "database", "networks", "computer networks", "ml", "machine learning"}
Mode = Literal["run", "submit"]


class ExecutorUnavailable(RuntimeError):
    pass


class ExecutorBusy(ExecutorUnavailable):
    pass


def _remote_verify(
    language: str, source_code: str, cases: list[dict[str, Any]], mode: Mode
) -> dict[str, Any]:
    url = os.getenv("JOBWAY_EXECUTOR_URL", "").rstrip("/")
    token = os.getenv("JOBWAY_EXECUTOR_TOKEN", "").strip()
    if not url or len(token) < 32:
        raise ExecutorUnavailable("Isolated execution is unavailable")

    payload = {
        "language": "python" if language in {"python", "python3"} else language,
        "code": source_code,
        "testCases": [
            {"input": item["input"], "expectedOutput": item.get("expected", item.get("expectedOutput", item.get("output")))}
            for item in cases
        ],
    }
    try:
        response = httpx.post(
            f"{url}/validate", json=payload,
            headers={"Authorization": f"Bearer {token}"}, timeout=55.0,
        )
        if response.status_code == 429:
            raise ExecutorBusy("Execution capacity reached")
        response.raise_for_status()
        raw = response.json()
        passed = raw["passedCount"]
        if (type(passed) is not int or not 0 <= passed <= len(cases)
                or raw["totalCount"] != len(cases)
                or raw["allPassed"] is not (passed == len(cases))):
            raise ValueError("Invalid grading response")
        result = {
            "all_passed": raw["allPassed"], "passed_count": passed,
            "total_count": len(cases), "results": [],
        }
        if mode == "run":
            result["results"] = [{
                "test_case": case.get("testCase"), "status": "Passed" if case.get("passed") else "Failed",
                "actual": case.get("actualOutput", ""), "expected": case.get("expectedOutput", ""),
                "runtime_ms": case.get("timeMs", 0), **({"error": case["error"]} if case.get("error") else {}),
            } for case in raw["results"]]
            if raw.get("error"):
                result["error"] = str(raw["error"])[:2000]
        return result
    except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError) as exc:
        raise ExecutorUnavailable("Isolated execution is unavailable") from exc


def run_user_code(
    question: dict[str, Any], language: str, source_code: str, mode: Mode = "run"
) -> dict[str, Any]:
    category = str(question.get("category", "")).lower()
    if str(question.get("type", "Programming")).lower() == "conceptual" or category in CONCEPTUAL:
        answer = " ".join(re.findall(r"\w+", source_code.lower()))
        points = question.get("key_points") or question.get("topics") or []
        phrases = [(point, " ".join(re.findall(r"\w+", str(point).lower()))) for point in points]
        matched = [point for point, phrase in phrases if phrase and f" {phrase} " in f" {answer} "]
        result = {
            "mode": mode, "conceptual": True,
            "all_passed": len(matched) >= max(1, (len(points) + 1) // 2), "results": [],
        }
        if mode == "run":
            result["matched_key_points"] = matched
        return result

    cases = (question.get("test_cases") or question.get("testCases") or [])[:3 if mode == "run" else 10]
    if not cases:
        raise ExecutorUnavailable("Test cases are unavailable")
    return {"mode": mode, "conceptual": False, **_remote_verify(language, source_code, cases, mode)}
