import os
import unittest
from unittest.mock import patch

import httpx

from backend.code_runner import ExecutorUnavailable, run_user_code


def isolated_grader(_url, *, json, **_kwargs):
    cases = json["testCases"]
    outputs = [
        {"testCase": i, "passed": True, "actualOutput": case["input"],
         "expectedOutput": case["expectedOutput"], "timeMs": 1}
        for i, case in enumerate(cases, 1)
    ]
    return httpx.Response(
        200,
        request=httpx.Request("POST", "http://executor.test/validate"),
        json={"allPassed": True, "passedCount": len(cases), "totalCount": len(cases), "results": outputs},
    )


class RunnerTests(unittest.TestCase):
    QUESTION = {"id": "sum", "type": "Programming", "category": "Arrays", "test_cases": [
        {"input": f"fixture-{i}", "expected": i} for i in range(10)
    ]}

    def setUp(self):
        settings = patch.dict(os.environ, {
            "JOBWAY_EXECUTOR_URL": "http://executor.test",
            "JOBWAY_EXECUTOR_TOKEN": "test-token" * 4,
        })
        grader = patch("backend.code_runner.httpx.post", side_effect=isolated_grader)
        self.addCleanup(settings.stop)
        self.addCleanup(grader.stop)
        settings.start()
        grader.start()

    def test_run_preserves_sample_details(self):
        result = run_user_code(self.QUESTION, "python", "print(0)", "run")
        self.assertEqual(result["total_count"], 3)
        self.assertEqual(result["results"][0]["actual"], "fixture-0")

    def test_submit_returns_summary_only(self):
        result = run_user_code(self.QUESTION, "python", "print(0)", "submit")
        self.assertEqual(result["total_count"], 10)
        self.assertTrue(result["all_passed"])
        self.assertEqual(result["results"], [])
        self.assertNotIn("fixture-", str(result))

    def test_local_execution_cannot_be_enabled(self):
        with patch.dict(os.environ, {"JOBWAY_EXECUTOR_URL": "", "JOBWAY_ENABLE_UNSAFE_LOCAL_EXECUTION": "1"}):
            with self.assertRaises(ExecutorUnavailable):
                run_user_code(self.QUESTION, "python", "print(0)", "submit")

    def test_conceptual_submit_keeps_rubric_private(self):
        question = {"type": "Conceptual", "key_points": ["public key"]}
        result = run_user_code(question, "python", "public key", "submit")
        self.assertTrue(result["all_passed"])
        self.assertNotIn("matched_key_points", result)


if __name__ == "__main__":
    unittest.main()
