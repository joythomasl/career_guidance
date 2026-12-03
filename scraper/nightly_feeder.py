"""Fetch a bounded LeetCode + theory batch and submit it to the backend."""

import argparse
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

sys.path.insert(0, str(Path(__file__).resolve().parent))
from content_normalizer import html_to_markdown
from feeder_client import FeederClient, FeederError, stable_external_id
from leetcode_scraper import LeetCodeScraper
from theory_scraper import fetch_theory_batch

load_dotenv(Path(__file__).resolve().parent.parent / "backend" / ".env")


def collect_leetcode(limit: int) -> list[dict]:
    scraper = LeetCodeScraper(timeout=10)
    problems = scraper.fetch_problem_list(limit=max(0, limit))
    records = []
    for problem in problems:
        if problem.get("paidOnly"):
            continue
        slug = problem.get("titleSlug")
        if not slug:
            continue
        detail = scraper.fetch_problem_details(slug)
        if not detail or detail.get("isPaidOnly"):
            continue
        title = str(detail.get("title") or problem.get("title") or "")[:200]
        statement = html_to_markdown(detail.get("content") or "")[:45_000]
        if not title or not statement:
            continue
        tags = [tag.get("name", "") for tag in problem.get("topicTags", []) if tag.get("name")]
        hints = scraper.fetch_problem_hints(slug)
        external_id = f"leetcode:{problem.get('frontendQuestionId') or slug}"
        records.append({
            "title": title,
            "raw_text": f"Problem Title: {title}\nDifficulty: {detail.get('difficulty') or problem.get('difficulty') or 'Unknown'}\n\nDescription:\n{statement}",
            "source": "LeetCode",
            "source_url": f"https://leetcode.com/problems/{slug}/",
            "external_id": external_id,
            "tags": tags[:15],
            "hints": [str(hint)[:600] for hint in hints[:12]],
            "source_metadata": {"content_type": "programming", "category": "DSA", "difficulty": detail.get("difficulty") or problem.get("difficulty"), "frontend_question_id": problem.get("frontendQuestionId")},
        })
        time.sleep(0.5)
    return records


def run(leetcode_limit: int = 5, theory_limit: int = 8) -> int:
    if leetcode_limit < 0 or theory_limit < 0:
        raise ValueError("batch limits must be zero or greater")
    client = FeederClient()
    client.preflight()
    records = collect_leetcode(leetcode_limit) + fetch_theory_batch(theory_limit)
    if not records:
        raise FeederError("No source records were collected")
    accepted, failures = 0, []
    for record in records:
        raw_text = str(record.get("raw_text", ""))[:50_000]
        if not raw_text.strip():
            failures.append(f"{record.get('source')}: empty content")
            continue
        record["raw_text"] = raw_text
        record["tags"] = record.get("tags", [])[:15]
        record["hints"] = record.get("hints", [])[:12]
        record["external_id"] = record.get("external_id") or stable_external_id(record["source"], record.get("source_url", ""), record.get("title", ""), raw_text)
        try:
            result = client.ingest(record)
            accepted += 1
            print(f"Queued {record['source']} record: {result.get('questionId', 'accepted')}")
        except FeederError as exc:
            failures.append(f"{record['source']} {record.get('source_url', '')}: {exc}")
    print(f"Feeder complete: {accepted}/{len(records)} accepted")
    if failures:
        for failure in failures[:10]:
            print(f"Failure: {failure}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("leetcode_limit", nargs="?", type=int, default=5)
    parser.add_argument("theory_limit", nargs="?", type=int, default=8)
    args = parser.parse_args()
    try:
        raise SystemExit(run(args.leetcode_limit, args.theory_limit))
    except FeederError as exc:
        print(f"Feeder stopped: {exc}", file=sys.stderr)
        raise SystemExit(1)
