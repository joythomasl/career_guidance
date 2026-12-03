import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import backend.main as main
from fastapi.testclient import TestClient
from tests.test_code_runner import isolated_grader


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(main.app)

    def test_recommendation_and_company_routes(self):
        quiz = self.client.get("/api/career/quiz").json()
        answers = {item["id"]: item["options"][0]["id"] for item in quiz}
        recommendations = self.client.post("/api/career/assess", json={"answers": answers})
        self.assertEqual(recommendations.status_code, 200)
        self.assertEqual(len(recommendations.json()["recommendations"]), 3)
        chances = self.client.get("/api/companies/chances")
        self.assertEqual(chances.status_code, 200)
        self.assertEqual(set(chances.json()), {"high_chance", "within_reach", "stretch_targets"})

    def test_run_and_submit_endpoints(self):
        private = {"id": "lc-two-sum", "title_slug": "two-sum", "type": "Programming", "test_cases": [
            {"input": f"private-fixture-{i}", "expected": str(i)} for i in range(10)
        ]}
        body = {"question_id": "lc-two-sum", "language": "python", "source_code": "print(0)"}
        with TemporaryDirectory() as tmp:
            bank = Path(tmp) / "private.json"
            bank.write_text(json.dumps([private]))
            with (patch.object(main, "QUESTIONS_PATH", bank),
                  patch.dict("os.environ", {
                      "JOBWAY_EXECUTOR_URL": "http://executor.test",
                      "JOBWAY_EXECUTOR_TOKEN": "test-token" * 4,
                  }),
                  patch("backend.code_runner.httpx.post", side_effect=isolated_grader) as grader,
                  TestClient(main.app) as client):
                catalog = client.get("/api/questions").json()
                self.assertNotIn("private-fixture", str(catalog))
                run = client.post("/api/code/run", json=body)
                self.assertEqual(run.status_code, 200)
                self.assertEqual(run.json()["total_count"], 1)
                self.assertNotIn("private-fixture", str(grader.call_args.kwargs["json"]))
                submit = client.post("/api/code/submit", json=body)
                self.assertEqual(submit.status_code, 200)
                self.assertEqual(submit.json()["total_count"], 10)
                self.assertTrue(submit.json()["marked_solved"])
                self.assertEqual(submit.json()["results"], [])
                self.assertNotIn("private-fixture", submit.text)

    def test_streamed_body_limit(self):
        def chunks():
            yield b" " * main.REQUEST_LIMIT
            yield b" "

        response = self.client.post("/api/career/assess", content=chunks())
        self.assertEqual(response.status_code, 413)

    def test_public_questions_do_not_disclose_answers_or_hidden_tests(self):
        questions = self.client.get("/api/questions").json()
        self.assertTrue(questions)
        self.assertTrue(all("reference_solution" not in item for item in questions))
        self.assertTrue(all(len(item.get("test_cases", [])) <= 1 for item in questions))

    def test_admin_endpoints_are_closed_without_configuration(self):
        self.assertEqual(self.client.get("/api/admin/overrides").status_code, 503)
        self.assertEqual(self.client.post("/api/pipeline/run").status_code, 503)
        self.assertEqual(self.client.post("/api/admin/login", json={"password": "admin123"}).status_code, 404)

    def test_validation_and_security_headers(self):
        response = self.client.get("/api/questions")
        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        self.assertEqual(response.headers["x-frame-options"], "DENY")
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        self.assertIn("SameSite=lax", response.headers["set-cookie"])
        invalid = self.client.post("/api/code/run", json={"question_id": "../secret", "language": "python", "source_code": "print(1)"})
        self.assertEqual(invalid.status_code, 422)
        oversized = self.client.post("/api/code/run", json={"question_id": "lc-two-sum", "language": "python", "source_code": "x" * 50001})
        self.assertEqual(oversized.status_code, 422)

    def test_anonymous_progress_is_isolated_by_session(self):
        first = TestClient(main.app)
        second = TestClient(main.app)
        selected = first.post("/api/workflow/select", json={"mode": "role", "target_id": "backend_swe"})
        self.assertEqual(selected.status_code, 200)
        self.assertEqual(first.get("/api/workflow/active").json()["target_id"], "backend_swe")
        self.assertEqual(second.get("/api/workflow/active").json(), {"active_workflow": None})

    def test_tampered_progress_cookie_is_rejected(self):
        client = TestClient(main.app)
        client.post("/api/workflow/select", json={"mode": "role", "target_id": "backend_swe"})
        client.cookies.set(main.SESSION_COOKIE, "tampered.payload")
        self.assertEqual(client.get("/api/workflow/active").json(), {"active_workflow": None})

    def test_public_only_deployment_disables_private_execution(self):
        missing_private_bank = Path("__jobway_missing_private_questions__.json")
        with patch.object(main, "QUESTIONS_PATH", missing_private_bank):
            questions = self.client.get("/api/questions")
            self.assertEqual(questions.status_code, 200)
            self.assertTrue(questions.json())
            execution = self.client.post(
                "/api/code/run",
                json={"question_id": "lc-two-sum", "language": "python", "source_code": "print(1)"},
            )
            self.assertEqual(execution.status_code, 503)


if __name__ == "__main__":
    unittest.main()
